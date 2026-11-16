-- ShareBite schema: coworking item sharing.
-- Reads are protected by RLS (members only see their own space's data).
-- All state-changing operations on requests go through SECURITY DEFINER functions that
-- lock the request row (SELECT ... FOR UPDATE), so concurrent joins are serialized and
-- nobody can claim the same remaining share twice.

create extension if not exists pgcrypto;

-- ───────────────────────────── Types ─────────────────────────────
create type request_status as enum ('open', 'fully_matched', 'purchasing', 'completed', 'cancelled', 'expired');
create type item_category as enum ('food', 'beverages', 'groceries', 'office', 'household', 'snacks', 'other');
create type share_mode as enum ('percent', 'quantity');
create type notification_type as enum (
  'new_request', 'joined', 'left', 'fully_matched', 'purchasing',
  'purchase_confirmed', 'cancelled', 'expired', 'deadline_soon', 'message'
);

-- ───────────────────────────── Tables ─────────────────────────────
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  avatar_color text not null default '#10b981',
  title text not null default '',
  bio text not null default '',
  created_at timestamptz not null default now()
);

create table coworking_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null default '',
  created_at timestamptz not null default now()
);

create table coworking_memberships (
  user_id uuid not null references profiles (id) on delete cascade,
  space_id uuid not null references coworking_spaces (id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  primary key (user_id, space_id)
);

create table notification_prefs (
  user_id uuid primary key references profiles (id) on delete cascade,
  new_requests boolean not null default true,
  joins boolean not null default true,
  matched boolean not null default true,
  purchases boolean not null default true,
  cancellations boolean not null default true,
  deadlines boolean not null default true,
  messages boolean not null default true,
  browser_push boolean not null default false
);

create table sharing_requests (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references coworking_spaces (id) on delete cascade,
  creator_id uuid not null references profiles (id),
  item_name text not null check (length(trim(item_name)) > 0),
  description text not null default '',
  category item_category not null default 'other',
  image_url text,
  total_price_cents integer not null check (total_price_cents > 0),
  share_mode share_mode not null default 'percent',
  total_units integer not null check (total_units >= 2),
  unit_label text not null default '%',
  deadline timestamptz not null,
  store text,
  notes text,
  status request_status not null default 'open',
  purchaser_id uuid references profiles (id),
  deadline_reminder_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sharing_requests (space_id, status, deadline);

create table request_participants (
  request_id uuid not null references sharing_requests (id) on delete cascade,
  user_id uuid not null references profiles (id),
  units integer not null check (units > 0),
  is_creator boolean not null default false,
  has_paid boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

create table request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references sharing_requests (id) on delete cascade,
  user_id uuid not null references profiles (id),
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on request_messages (request_id, created_at);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  request_id uuid references sharing_requests (id) on delete cascade,
  actor_id uuid references profiles (id),
  type notification_type not null,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);

create table purchase_records (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references sharing_requests (id) on delete cascade,
  purchaser_id uuid not null references profiles (id),
  actual_total_cents integer not null check (actual_total_cents > 0),
  purchased_at timestamptz not null default now(),
  note text
);

-- ───────────────────────────── Helpers ─────────────────────────────
create or replace function is_space_member(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from coworking_memberships where space_id = p_space and user_id = auth.uid());
$$;

create or replace function is_participant(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from request_participants where request_id = p_request and user_id = auth.uid());
$$;

create or replace function fmt_money(cents integer) returns text language sql immutable as $$
  select '$' || to_char(cents / 100.0, 'FM999999990.00');
$$;

create or replace function fmt_units(r sharing_requests, units integer) returns text language sql immutable as $$
  select case when r.share_mode = 'percent' then units || '%' else units || ' ' || r.unit_label end;
$$;

create or replace function first_name(p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select split_part(full_name, ' ', 1) from profiles where id = p_user;
$$;

/** Insert a notification for each recipient, skipping the actor and honouring their preferences. */
create or replace function notify_users(
  p_recipients uuid[], p_type notification_type, p_request uuid, p_actor uuid, p_title text, p_body text
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, request_id, actor_id, type, title, body)
  select distinct r.uid, p_request, p_actor, p_type, p_title, p_body
  from unnest(p_recipients) as r(uid)
  left join notification_prefs np on np.user_id = r.uid
  where r.uid is distinct from p_actor
    and coalesce(case p_type
      when 'new_request' then np.new_requests
      when 'joined' then np.joins
      when 'left' then np.joins
      when 'fully_matched' then np.matched
      when 'purchasing' then np.purchases
      when 'purchase_confirmed' then np.purchases
      when 'cancelled' then np.cancellations
      when 'expired' then np.cancellations
      when 'deadline_soon' then np.deadlines
      when 'message' then np.messages
    end, true);
end $$;

create or replace function participant_ids(p_request uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from request_participants where request_id = p_request;
$$;

/** Lock the request row for this transaction and check the caller belongs to its space. */
create or replace function lock_request(p_request uuid) returns sharing_requests
language plpgsql security definer set search_path = public as $$
declare r sharing_requests;
begin
  select * into r from sharing_requests where id = p_request for update;
  if not found or not is_space_member(r.space_id) then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;
  return r;
end $$;

-- ───────────────────────────── RPC: lifecycle ─────────────────────────────
create or replace function create_request(
  p_space uuid, p_item_name text, p_description text, p_category item_category, p_image_url text,
  p_total_price_cents integer, p_share_mode share_mode, p_total_units integer, p_unit_label text,
  p_creator_units integer, p_deadline timestamptz, p_store text, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_total integer := case when p_share_mode = 'percent' then 100 else p_total_units end;
  r sharing_requests;
begin
  if not is_space_member(p_space) then raise exception 'Not a member of this space.' using errcode = '42501'; end if;
  if p_creator_units < 1 or p_creator_units >= v_total then raise exception 'Keep some of the item available for others.'; end if;
  if p_deadline <= now() then raise exception 'The deadline must be in the future.'; end if;

  insert into sharing_requests (space_id, creator_id, item_name, description, category, image_url,
    total_price_cents, share_mode, total_units, unit_label, deadline, store, notes)
  values (p_space, auth.uid(), trim(p_item_name), coalesce(trim(p_description), ''), p_category, p_image_url,
    p_total_price_cents, p_share_mode, v_total,
    case when p_share_mode = 'percent' then '%' else coalesce(nullif(trim(p_unit_label), ''), 'units') end,
    p_deadline, nullif(trim(p_store), ''), nullif(trim(p_notes), ''))
  returning * into r;
  v_id := r.id;

  insert into request_participants (request_id, user_id, units, is_creator) values (v_id, auth.uid(), p_creator_units, true);

  perform notify_users(
    array(select user_id from coworking_memberships where space_id = p_space),
    'new_request', v_id, auth.uid(), 'New sharing request',
    first_name(auth.uid()) || ' wants to buy ' || r.item_name || ' and is looking for someone to share the remaining '
      || fmt_units(r, v_total - p_creator_units) || '. Join and pay only '
      || fmt_money(round(r.total_price_cents::numeric * (v_total - p_creator_units) / v_total)::int) || '!');
  return v_id;
end $$;

/** Claim or change the caller's share. Serialized by the row lock on the request. */
create or replace function join_request(p_request uuid, p_units integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  r sharing_requests := lock_request(p_request);
  v_existing request_participants;
  v_others integer;
  v_remaining integer;
begin
  if r.status <> 'open' then raise exception 'This request is no longer accepting members.' using errcode = 'P0001'; end if;
  if r.deadline <= now() then raise exception 'The deadline has passed.'; end if;
  if p_units < 1 then raise exception 'Choose at least 1 unit.'; end if;

  select * into v_existing from request_participants where request_id = p_request and user_id = auth.uid();
  select coalesce(sum(units), 0) into v_others from request_participants where request_id = p_request and user_id <> auth.uid();
  if p_units > r.total_units - v_others then
    raise exception 'Only % is still available — someone may have just joined.', fmt_units(r, r.total_units - v_others) using errcode = 'P0001';
  end if;
  if v_existing.is_creator and p_units >= r.total_units then raise exception 'Leave some for others.'; end if;

  insert into request_participants (request_id, user_id, units) values (p_request, auth.uid(), p_units)
  on conflict (request_id, user_id) do update set units = excluded.units;

  v_remaining := r.total_units - v_others - p_units;
  perform notify_users(participant_ids(p_request), 'joined', p_request, auth.uid(),
    first_name(auth.uid()) || ' joined ' || r.item_name,
    first_name(auth.uid()) || ' claimed ' || fmt_units(r, p_units) || ' for '
      || fmt_money(round(r.total_price_cents::numeric * p_units / r.total_units)::int) || '.');

  if v_remaining = 0 then
    update sharing_requests set status = 'fully_matched', updated_at = now() where id = p_request;
    perform notify_users(participant_ids(p_request), 'fully_matched', p_request, null,
      'Fully matched! 🎉', r.item_name || ' is 100% claimed. Decide who buys it in the chat.');
  else
    update sharing_requests set updated_at = now() where id = p_request;
  end if;
end $$;

create or replace function leave_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request); v_units integer;
begin
  if r.status not in ('open', 'fully_matched') then raise exception 'You can''t leave once the purchase has started.'; end if;
  delete from request_participants where request_id = p_request and user_id = auth.uid() and not is_creator
  returning units into v_units;
  if v_units is null then raise exception 'You''re not a non-creator participant of this request.'; end if;
  update sharing_requests set status = 'open', updated_at = now() where id = p_request;
  perform notify_users(participant_ids(p_request), 'left', p_request, auth.uid(),
    first_name(auth.uid()) || ' left ' || r.item_name, fmt_units(r, v_units) || ' is available again.');
end $$;

create or replace function start_purchase(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request);
begin
  if not is_participant(p_request) then raise exception 'Only participants can buy this item.' using errcode = '42501'; end if;
  if r.status <> 'fully_matched' then raise exception 'The item needs to be fully matched first.'; end if;
  update sharing_requests set status = 'purchasing', purchaser_id = auth.uid(), updated_at = now() where id = p_request;
  perform notify_users(participant_ids(p_request), 'purchasing', p_request, auth.uid(), 'Purchase in progress',
    first_name(auth.uid()) || ' is buying ' || r.item_name || '. Check the chat for pickup details.');
end $$;

create or replace function complete_purchase(p_request uuid, p_actual_cents integer, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request);
begin
  if r.status <> 'purchasing' then raise exception 'This request isn''t being purchased.'; end if;
  if auth.uid() not in (r.purchaser_id, r.creator_id) then raise exception 'Only the buyer or creator can confirm.' using errcode = '42501'; end if;
  if p_actual_cents <= 0 then raise exception 'Enter the amount you paid.'; end if;
  insert into purchase_records (request_id, purchaser_id, actual_total_cents, note)
  values (p_request, r.purchaser_id, p_actual_cents, nullif(trim(p_note), ''));
  update request_participants set has_paid = true where request_id = p_request and user_id = r.purchaser_id;
  update sharing_requests set status = 'completed', updated_at = now() where id = p_request;
  perform notify_users(participant_ids(p_request), 'purchase_confirmed', p_request, auth.uid(), 'Purchase confirmed',
    r.item_name || ' was bought for ' || fmt_money(p_actual_cents) || '. Open the request to see your share.');
end $$;

create or replace function cancel_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request);
begin
  if r.creator_id <> auth.uid() and not exists (
    select 1 from coworking_memberships where space_id = r.space_id and user_id = auth.uid() and role = 'admin'
  ) then raise exception 'Only the creator can cancel this request.' using errcode = '42501'; end if;
  if r.status not in ('open', 'fully_matched', 'purchasing') then raise exception 'This request is already closed.'; end if;
  update sharing_requests set status = 'cancelled', updated_at = now() where id = p_request;
  perform notify_users(participant_ids(p_request), 'cancelled', p_request, auth.uid(), 'Request cancelled',
    first_name(auth.uid()) || ' cancelled ' || r.item_name || '. No payment is needed.');
end $$;

create or replace function set_paid(p_request uuid, p_user uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request);
begin
  if auth.uid() not in (p_user, coalesce(r.purchaser_id, p_user)) then
    raise exception 'Only the buyer or that member can update payment.' using errcode = '42501';
  end if;
  update request_participants set has_paid = p_paid where request_id = p_request and user_id = p_user;
end $$;

/** Expire overdue open requests and send deadline reminders. Schedule with pg_cron every minute:
 *  select cron.schedule('sharebite-maintenance', '* * * * *', 'select run_maintenance()'); */
create or replace function run_maintenance() returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests;
begin
  for r in select * from sharing_requests where status = 'open' and deadline <= now() for update skip locked loop
    update sharing_requests set status = 'expired', updated_at = now() where id = r.id;
    perform notify_users(participant_ids(r.id), 'expired', r.id, null, 'Request expired',
      r.item_name || ' reached its deadline before it was fully matched.');
  end loop;
  for r in select * from sharing_requests
           where status = 'open' and not deadline_reminder_sent and deadline <= now() + interval '1 hour'
           for update skip locked loop
    update sharing_requests set deadline_reminder_sent = true where id = r.id;
    perform notify_users(participant_ids(r.id), 'deadline_soon', r.id, null, 'Deadline in under an hour ⏰',
      r.item_name || ' still has unclaimed shares.');
  end loop;
end $$;

-- Chat messages notify the other participants.
create or replace function on_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_users(participant_ids(new.request_id), 'message', new.request_id, new.user_id,
    first_name(new.user_id) || ' · ' || (select item_name from sharing_requests where id = new.request_id),
    left(new.body, 120));
  return new;
end $$;
create trigger request_messages_notify after insert on request_messages for each row execute function on_message_insert();

-- New auth users get a profile + default prefs.
create or replace function on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  insert into notification_prefs (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function on_auth_user_created();

-- ───────────────────────────── Row level security ─────────────────────────────
alter table profiles enable row level security;
alter table coworking_spaces enable row level security;
alter table coworking_memberships enable row level security;
alter table notification_prefs enable row level security;
alter table sharing_requests enable row level security;
alter table request_participants enable row level security;
alter table request_messages enable row level security;
alter table notifications enable row level security;
alter table purchase_records enable row level security;

-- Profiles: visible to people who share a space with you; editable only by yourself.
create policy "profiles: read co-members" on profiles for select using (
  id = auth.uid() or exists (
    select 1 from coworking_memberships a join coworking_memberships b on a.space_id = b.space_id
    where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy "profiles: update self" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy "spaces: read own" on coworking_spaces for select using (is_space_member(id));
create policy "memberships: read own space" on coworking_memberships for select using (is_space_member(space_id));

create policy "prefs: own" on notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Requests & participants: read-only for space members. Writes only via the RPCs above.
create policy "requests: read own space" on sharing_requests for select using (is_space_member(space_id));
create policy "participants: read own space" on request_participants for select using (
  exists (select 1 from sharing_requests r where r.id = request_id and is_space_member(r.space_id))
);
create policy "purchases: read own space" on purchase_records for select using (
  exists (select 1 from sharing_requests r where r.id = request_id and is_space_member(r.space_id))
);

-- Chat: only participants of the request can read and post.
create policy "messages: participants read" on request_messages for select using (is_participant(request_id));
create policy "messages: participants post" on request_messages for insert with check (user_id = auth.uid() and is_participant(request_id));

create policy "notifications: own" on notifications for select using (user_id = auth.uid());
create policy "notifications: mark read" on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

grant execute on function create_request, join_request, leave_request, start_purchase, complete_purchase,
  cancel_request, set_paid, run_maintenance to authenticated;

-- ───────────────────────────── Realtime ─────────────────────────────
alter publication supabase_realtime add table sharing_requests, request_participants, request_messages, notifications, purchase_records;
