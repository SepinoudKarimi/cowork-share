-- ════════════════════════════════════════════════════════════════════════════
-- 0003 · Multi-Space platform
--
-- Turns the single-coworking model into general-purpose Spaces:
--   * coworking_spaces → spaces (type, currency, privacy, join policy, archive, …)
--   * coworking_memberships → space_memberships with owner/admin/member roles
--   * invitations (secure codes, expiry, max uses, revocation), join requests,
--     brute-force protection for code lookups
--   * weight / volume / equal-split sharing, per-request currency
--   * Space-aware notifications + per-user and per-Space notification preferences
--   * favourite items, digest queue
--
-- Existing data is preserved: every existing coworking space becomes a "coworking"
-- Space; its earliest admin (or, failing that, earliest member) becomes the owner;
-- requests inherit the Space's currency; notifications are linked to their Space.
--
-- Security model (unchanged principle): RLS restricts every read to members of the
-- row's Space; requests, participants, memberships, invites and purchases have NO
-- write policies — every change goes through a SECURITY DEFINER function below that
-- checks membership + role (the permission matrix mirrors src/lib/permissions.ts)
-- and locks the rows it changes.
-- ════════════════════════════════════════════════════════════════════════════

-- ───────────── Enums (new values are only used inside function bodies) ─────────────
alter type share_mode add value if not exists 'weight';
alter type share_mode add value if not exists 'volume';
alter type share_mode add value if not exists 'equal';
alter type notification_type add value if not exists 'member_joined';
alter type notification_type add value if not exists 'join_request';
alter type notification_type add value if not exists 'join_approved';
alter type notification_type add value if not exists 'join_rejected';
alter type notification_type add value if not exists 'role_changed';
alter type notification_type add value if not exists 'member_removed';
alter type notification_type add value if not exists 'digest';

-- ───────────── Spaces ─────────────
alter table coworking_spaces rename to spaces;
alter table coworking_memberships rename to space_memberships;

alter table spaces
  add column description text not null default '' check (length(description) <= 280),
  add column type text not null default 'coworking'
    check (type in ('household', 'coworking', 'university', 'family', 'neighborhood', 'friends', 'office', 'community', 'other')),
  add column emoji text not null default '🏢' check (length(emoji) between 1 and 16),
  add column color text not null default '#10b981' check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column cover_url text check (cover_url is null or cover_url like 'https://%'),
  add column language text not null default 'en' check (language in ('en', 'fa', 'de')),
  add column currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  add column location text check (length(location) <= 80),
  add column visibility text not null default 'private' check (visibility in ('private', 'discoverable')),
  add column join_policy text not null default 'open' check (join_policy in ('open', 'approval')),
  add column archived_at timestamptz,
  add column created_by uuid references profiles (id);
update spaces set location = nullif(trim(city), '');
alter table spaces drop column city;
alter table spaces add constraint spaces_name_length check (length(trim(name)) between 2 and 60);
create index spaces_discoverable_idx on spaces (visibility) where archived_at is null;

alter table space_memberships drop constraint if exists coworking_memberships_role_check;
alter table space_memberships add constraint space_memberships_role_check check (role in ('owner', 'admin', 'member'));

-- Promote one owner per existing Space: earliest admin, else earliest member.
with ranked as (
  select space_id, user_id,
         row_number() over (partition by space_id order by (role = 'admin') desc, joined_at) as rn
  from space_memberships
)
update space_memberships m set role = 'owner'
from ranked r where r.space_id = m.space_id and r.user_id = m.user_id and r.rn = 1;
update spaces s set created_by = (select user_id from space_memberships where space_id = s.id and role = 'owner');

create unique index space_one_owner on space_memberships (space_id) where role = 'owner';
create index space_memberships_user_idx on space_memberships (user_id);

-- ───────────── Invitations & join requests ─────────────
create table space_invites (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references spaces (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{2,8}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$'),
  created_by uuid not null references profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses between 1 and 1000),
  uses integer not null default 0 check (uses >= 0),
  revoked_at timestamptz
);
create index space_invites_space_idx on space_invites (space_id);

create table space_join_requests (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references spaces (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid references profiles (id),
  decided_at timestamptz
);
create unique index space_join_requests_pending on space_join_requests (space_id, user_id) where status = 'pending';

-- Failed invite lookups, for rate limiting (8 per user per 15 minutes).
create table invite_attempts (
  user_id uuid not null references profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index invite_attempts_user_idx on invite_attempts (user_id, at desc);

-- ───────────── Requests: currency & new share modes ─────────────
alter table sharing_requests add column currency text;
update sharing_requests r set currency = s.currency from spaces s where s.id = r.space_id;
alter table sharing_requests alter column currency set not null;
alter table sharing_requests add constraint sharing_requests_currency check (currency ~ '^[A-Z]{3}$');
alter table sharing_requests add constraint sharing_requests_total_units_max check (total_units <= 100000);
create index sharing_requests_space_status_idx on sharing_requests (space_id, status, deadline);

-- ───────────── Notifications ─────────────
alter table notifications
  add column space_id uuid references spaces (id) on delete cascade,
  add column priority text not null default 'critical' check (priority in ('critical', 'membership', 'discovery')),
  add column silent boolean not null default false,
  add column dedupe_key text;
update notifications n set space_id = r.space_id from sharing_requests r where r.id = n.request_id;
update notifications set priority = 'discovery' where type = 'new_request';
create unique index notifications_dedupe on notifications (dedupe_key) where dedupe_key is not null;
create index notifications_user_space_idx on notifications (user_id, space_id, created_at desc);

-- Global preferences: topics, followed categories, importance, digest, quiet hours (in the user's time zone).
alter table notification_prefs
  add column membership boolean not null default true,
  add column followed_categories item_category[] not null default '{}',
  add column important_only boolean not null default false,
  add column frequency text not null default 'instant' check (frequency in ('instant', 'digest')),
  add column digest_hour smallint not null default 18 check (digest_hour between 0 and 23),
  add column quiet_enabled boolean not null default false,
  add column quiet_start time not null default '22:00',
  add column quiet_end time not null default '07:00',
  add column time_zone text not null default 'UTC',
  add column last_digest_on date;
update notification_prefs set purchases = purchases and cancellations;
alter table notification_prefs drop column cancellations;

create table space_notification_prefs (
  user_id uuid not null references profiles (id) on delete cascade,
  space_id uuid not null references spaces (id) on delete cascade,
  level text not null check (level in ('important', 'muted')),
  primary key (user_id, space_id)
);

create table digest_queue (
  user_id uuid not null references profiles (id) on delete cascade,
  space_id uuid not null references spaces (id) on delete cascade,
  request_id uuid not null references sharing_requests (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index digest_queue_user_idx on digest_queue (user_id);

-- ───────────── Favourite items ─────────────
create table favorite_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  item_name text not null check (length(trim(item_name)) between 1 and 80),
  category item_category not null,
  share_mode share_mode not null,
  total_units integer not null check (total_units between 2 and 100000),
  unit_label text not null default '',
  total_price_cents integer not null check (total_price_cents > 0),
  store text,
  created_at timestamptz not null default now()
);
create unique index favorite_items_unique on favorite_items (user_id, lower(item_name));

-- ════════════════════════════ Helpers ════════════════════════════

create or replace function space_role(p_space uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from space_memberships where space_id = p_space and user_id = auth.uid();
$$;

create or replace function is_space_member(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from space_memberships where space_id = p_space and user_id = auth.uid());
$$;

/** Permission matrix — keep in sync with src/lib/permissions.ts. */
create or replace function role_can(p_role text, p_permission text) returns boolean
language sql immutable as $$
  select p_role is not null and case p_permission
    when 'space.view' then true
    when 'space.update' then p_role in ('owner', 'admin')
    when 'space.archive' then p_role = 'owner'
    when 'space.delete' then p_role = 'owner'
    when 'space.leave' then p_role in ('admin', 'member')
    when 'invites.manage' then p_role in ('owner', 'admin')
    when 'members.approve' then p_role in ('owner', 'admin')
    when 'members.remove' then p_role in ('owner', 'admin')
    when 'members.setRole' then p_role = 'owner'
    when 'ownership.transfer' then p_role = 'owner'
    when 'request.create' then true
    when 'request.join' then true
    when 'request.moderate' then p_role in ('owner', 'admin')
    when 'chat.post' then true
    else false
  end;
$$;

/** Raise unless the caller has `p_permission` in the Space. Non-members get "not found" (no existence leak). */
create or replace function require_space(p_space uuid, p_permission text default 'space.view', p_write boolean default false)
returns spaces language plpgsql stable security definer set search_path = public as $$
declare s spaces; r text := space_role(p_space);
begin
  select * into s from spaces where id = p_space;
  if not found or r is null then raise exception 'spaceNotFound' using errcode = 'P0002'; end if;
  if not role_can(r, p_permission) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_write and s.archived_at is not null then raise exception 'spaceArchived' using errcode = 'P0001'; end if;
  return s;
end $$;

/** Lock a request row for this transaction and check the caller's access to its Space. */
drop function if exists lock_request(uuid);
create or replace function lock_request(p_request uuid, p_permission text default 'space.view', p_write boolean default false)
returns sharing_requests language plpgsql security definer set search_path = public as $$
declare r sharing_requests;
begin
  select * into r from sharing_requests where id = p_request for update;
  if not found or not is_space_member(r.space_id) then raise exception 'notFound' using errcode = 'P0002'; end if;
  perform require_space(r.space_id, p_permission, p_write);
  return r;
end $$;

/** Uniform random code symbols via rejection sampling (no modulo bias). */
create or replace function random_code_symbols(p_len integer) returns text
language plpgsql volatile as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  out text := '';
  b integer;
begin
  while length(out) < p_len loop
    b := get_byte(gen_random_bytes(1), 0);
    if b < 248 then out := out || substr(alphabet, (b % 31) + 1, 1); end if;
  end loop;
  return out;
end $$;

create or replace function generate_invite_code(p_name text) returns text
language plpgsql volatile as $$
declare prefix text; r text;
begin
  prefix := coalesce(nullif(left(regexp_replace(upper(split_part(trim(unaccent_safe(p_name)), ' ', 1)), '[^A-Z0-9]', '', 'g'), 8), ''), 'SPACE');
  if length(prefix) < 2 then prefix := 'SPACE'; end if;
  loop
    r := random_code_symbols(8);
    exit when not exists (select 1 from space_invites where code = prefix || '-' || left(r, 4) || '-' || right(r, 4));
  end loop;
  return prefix || '-' || left(r, 4) || '-' || right(r, 4);
end $$;

/** unaccent may not be installed; fall back to the input. */
create or replace function unaccent_safe(p text) returns text language plpgsql stable as $$
begin
  return unaccent(p);
exception when undefined_function then
  return p;
end $$;

create or replace function invite_status(i space_invites) returns text language sql stable as $$
  select case
    when i.revoked_at is not null then 'revoked'
    when i.expires_at is not null and i.expires_at <= now() then 'expired'
    when i.max_uses is not null and i.uses >= i.max_uses then 'exhausted'
    else 'active' end;
$$;

-- ════════════════════════════ Notification fan-out with preferences ════════════════════════════

create or replace function notification_topic(p_type notification_type) returns text language sql immutable as $$
  select case p_type::text
    when 'new_request' then 'new_requests' when 'digest' then 'new_requests'
    when 'joined' then 'joins' when 'left' then 'joins'
    when 'fully_matched' then 'matched'
    when 'purchasing' then 'purchases' when 'purchase_confirmed' then 'purchases'
    when 'cancelled' then 'purchases' when 'expired' then 'purchases'
    when 'message' then 'messages'
    when 'deadline_soon' then 'deadlines'
    else 'membership' end;
$$;

create or replace function notification_priority(p_type notification_type) returns text language sql immutable as $$
  select case
    when p_type::text in ('new_request', 'digest') then 'discovery'
    when notification_topic(p_type) = 'membership' then 'membership'
    else 'critical' end;
$$;

/**
 * Deliver to each recipient according to their preferences (mirrors src/lib/notification-policy.ts):
 * topic switches, per-Space level (muted/important), important-only, followed categories,
 * digest batching for discovery, quiet hours (silent), and de-duplication.
 */
create or replace function notify_space(
  p_recipients uuid[], p_type notification_type, p_space uuid, p_request uuid, p_actor uuid,
  p_title text, p_body text, p_params jsonb, p_category item_category default null, p_dedupe text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  pr notification_prefs;
  lvl text;
  topic text := notification_topic(p_type);
  prio text := notification_priority(p_type);
  topic_on boolean;
  local_now time;
  is_quiet boolean;
  space_name text := (select name from spaces where id = p_space);
begin
  foreach u in array (select array_agg(distinct x) from unnest(p_recipients) x) loop
    continue when u is null or u is not distinct from p_actor;
    select * into pr from notification_prefs where user_id = u;
    lvl := coalesce((select level from space_notification_prefs where user_id = u and space_id = p_space), 'all');
    topic_on := case topic
      when 'new_requests' then coalesce(pr.new_requests, true) when 'joins' then coalesce(pr.joins, true)
      when 'matched' then coalesce(pr.matched, true) when 'purchases' then coalesce(pr.purchases, true)
      when 'messages' then coalesce(pr.messages, true) when 'deadlines' then coalesce(pr.deadlines, true)
      else coalesce(pr.membership, true) end;
    continue when not topic_on;
    if prio = 'discovery' then
      continue when lvl <> 'all' or coalesce(pr.important_only, false);
      continue when p_type = 'new_request' and coalesce(cardinality(pr.followed_categories), 0) > 0
                    and (p_category is null or not p_category = any (pr.followed_categories));
      if p_type = 'new_request' and pr.frequency = 'digest' then
        insert into digest_queue (user_id, space_id, request_id) values (u, p_space, p_request);
        continue;
      end if;
    elsif prio = 'membership' then
      continue when lvl = 'muted';
    end if;
    local_now := (now() at time zone coalesce(pr.time_zone, 'UTC'))::time;
    is_quiet := coalesce(pr.quiet_enabled, false) and pr.quiet_start <> pr.quiet_end and case
      when pr.quiet_start < pr.quiet_end then local_now >= pr.quiet_start and local_now < pr.quiet_end
      else local_now >= pr.quiet_start or local_now < pr.quiet_end end;
    insert into notifications (user_id, space_id, request_id, actor_id, type, priority, title, body, params, silent, dedupe_key)
    values (u, p_space, p_request, p_actor, p_type, prio,
            coalesce(space_name || ': ', '') || p_title, p_body,
            coalesce(p_params, '{}'::jsonb) || jsonb_build_object('space', space_name),
            is_quiet, case when p_dedupe is null then null else p_dedupe || ':' || u end)
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  end loop;
end $$;

create or replace function space_member_ids(p_space uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from space_memberships where space_id = p_space;
$$;
create or replace function space_manager_ids(p_space uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from space_memberships where space_id = p_space and role in ('owner', 'admin');
$$;

-- ════════════════════════════ Spaces RPCs ════════════════════════════

create or replace function create_space(
  p_name text, p_description text, p_type text, p_emoji text, p_color text, p_cover_url text,
  p_language text, p_currency text, p_location text, p_visibility text, p_join_policy text
) returns uuid language plpgsql security definer set search_path = public as $$
declare s spaces;
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  insert into spaces (name, description, type, emoji, color, cover_url, language, currency, location, visibility, join_policy, created_by)
  values (trim(p_name), coalesce(trim(p_description), ''), p_type, p_emoji, p_color, p_cover_url, p_language, upper(p_currency),
          nullif(trim(p_location), ''), p_visibility, p_join_policy, auth.uid())
  returning * into s;
  insert into space_memberships (space_id, user_id, role) values (s.id, auth.uid(), 'owner');
  insert into space_invites (space_id, code, created_by) values (s.id, generate_invite_code(s.name), auth.uid());
  return s.id;
end $$;

create or replace function update_space(p_space uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space, 'space.update', true);
  update spaces set
    name = coalesce(trim(p_patch ->> 'name'), name),
    description = coalesce(p_patch ->> 'description', description),
    type = coalesce(p_patch ->> 'type', type),
    emoji = coalesce(p_patch ->> 'emoji', emoji),
    color = coalesce(p_patch ->> 'color', color),
    cover_url = case when p_patch ? 'cover_url' then p_patch ->> 'cover_url' else cover_url end,
    language = coalesce(p_patch ->> 'language', language),
    currency = coalesce(upper(p_patch ->> 'currency'), currency),
    location = case when p_patch ? 'location' then nullif(trim(p_patch ->> 'location'), '') else location end,
    visibility = coalesce(p_patch ->> 'visibility', visibility),
    join_policy = coalesce(p_patch ->> 'join_policy', join_policy)
  where id = p_space;
end $$;

create or replace function set_space_archived(p_space uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space, 'space.archive');
  if p_archived and exists (select 1 from sharing_requests where space_id = p_space and status = 'purchasing') then
    raise exception 'hasActivePurchases' using errcode = 'P0001';
  end if;
  update spaces set archived_at = case when p_archived then now() else null end where id = p_space;
  if p_archived then
    update sharing_requests set status = 'cancelled', updated_at = now()
    where space_id = p_space and status in ('open', 'fully_matched');
  end if;
end $$;

create or replace function delete_space(p_space uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space, 'space.delete');
  if exists (select 1 from sharing_requests where space_id = p_space and status = 'purchasing') then
    raise exception 'hasActivePurchases' using errcode = 'P0001';
  end if;
  delete from spaces where id = p_space; -- cascades to memberships, invites, requests, notifications, …
end $$;

/** Release a (leaving/removed) member's open claims; cancel their open requests. Purchases in progress keep them. */
create or replace function release_member(p_space uuid, p_user uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests; p request_participants; name text := first_name(p_user);
begin
  for r in select * from sharing_requests where space_id = p_space and status in ('open', 'fully_matched') for update loop
    select * into p from request_participants where request_id = r.id and user_id = p_user;
    continue when not found;
    if p.is_creator then
      update sharing_requests set status = 'cancelled', updated_at = now() where id = r.id;
      perform notify_space(participant_ids(r.id), 'cancelled', p_space, r.id, p_actor, 'Request cancelled',
        r.item_name || ' was cancelled because ' || name || ' left the Space.', jsonb_build_object('actor', name, 'item', r.item_name));
    else
      delete from request_participants where request_id = r.id and user_id = p_user;
      update sharing_requests set status = 'open', updated_at = now() where id = r.id;
      perform notify_space(participant_ids(r.id), 'left', p_space, r.id, p_user, name || ' left ' || r.item_name,
        'A share is available again.', jsonb_build_object('actor', name, 'item', r.item_name, 'units', p.units, 'mode', r.share_mode, 'unit', r.unit_label));
    end if;
  end loop;
  delete from space_memberships where space_id = p_space and user_id = p_user;
  delete from space_notification_prefs where space_id = p_space and user_id = p_user;
end $$;

create or replace function leave_space(p_space uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space);
  if not role_can(space_role(p_space), 'space.leave') then raise exception 'ownerCantLeave' using errcode = 'P0001'; end if;
  perform release_member(p_space, auth.uid(), auth.uid());
end $$;

create or replace function join_space_internal(p_space spaces) returns jsonb
language plpgsql security definer set search_path = public as $$
declare name text := first_name(auth.uid());
begin
  if is_space_member(p_space.id) then return jsonb_build_object('status', 'member', 'space_id', p_space.id); end if;
  if p_space.join_policy = 'approval' then
    insert into space_join_requests (space_id, user_id) values (p_space.id, auth.uid()) on conflict do nothing;
    perform notify_space(space_manager_ids(p_space.id), 'join_request', p_space.id, null, auth.uid(),
      name || ' wants to join', name || ' asked to join the Space.', jsonb_build_object('actor', name));
    return jsonb_build_object('status', 'pending', 'space_id', p_space.id);
  end if;
  insert into space_memberships (space_id, user_id, role) values (p_space.id, auth.uid(), 'member');
  perform notify_space(space_manager_ids(p_space.id), 'member_joined', p_space.id, null, auth.uid(),
    name || ' joined', name || ' joined the Space.', jsonb_build_object('actor', name));
  return jsonb_build_object('status', 'joined', 'space_id', p_space.id);
end $$;

/**
 * Look up an invite. Failed lookups are recorded and the function RETURNS a status instead of raising,
 * so the attempt row is committed (raising would roll it back and defeat the rate limit).
 */
create or replace function lookup_invite(p_code text) returns space_invites
language plpgsql security definer set search_path = public as $$
declare i space_invites; code text := regexp_replace(upper(trim(p_code)), '[^A-Z0-9-]', '', 'g');
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  delete from invite_attempts where at < now() - interval '1 hour';
  if (select count(*) from invite_attempts where user_id = auth.uid() and at > now() - interval '15 minutes') >= 8 then
    raise exception 'tooManyAttempts' using errcode = 'P0429';
  end if;
  select i2.* into i from space_invites i2 join spaces s on s.id = i2.space_id where i2.code = code and s.archived_at is null;
  if not found then insert into invite_attempts (user_id) values (auth.uid()); return null; end if;
  return i;
end $$;

create or replace function preview_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i space_invites := lookup_invite(p_code); s spaces;
begin
  if i.id is null then return jsonb_build_object('error', 'inviteInvalid'); end if;
  select * into s from spaces where id = i.space_id;
  return jsonb_build_object(
    'id', s.id, 'name', s.name, 'description', s.description, 'type', s.type, 'emoji', s.emoji, 'color', s.color,
    'location', s.location, 'join_policy', s.join_policy, 'invite_status', invite_status(i),
    'member_count', (select count(*) from space_memberships where space_id = s.id),
    'already_member', is_space_member(s.id),
    'pending_request', exists (select 1 from space_join_requests where space_id = s.id and user_id = auth.uid() and status = 'pending'));
end $$;

create or replace function join_with_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i space_invites := lookup_invite(p_code); s spaces; res jsonb; st text;
begin
  if i.id is null then return jsonb_build_object('error', 'inviteInvalid'); end if;
  select * into s from spaces where id = i.space_id for update;
  if is_space_member(s.id) then return jsonb_build_object('status', 'member', 'space_id', s.id); end if;
  st := invite_status(i);
  if st <> 'active' then return jsonb_build_object('error', 'invite' || initcap(st)); end if;
  res := join_space_internal(s);
  if res ->> 'status' = 'joined' then update space_invites set uses = uses + 1 where id = i.id; end if;
  return res;
end $$;

create or replace function request_to_join(p_space uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s spaces;
begin
  select * into s from spaces where id = p_space and archived_at is null and (visibility = 'discoverable' or is_space_member(id));
  if not found then raise exception 'spaceNotFound' using errcode = 'P0002'; end if;
  return join_space_internal(s);
end $$;

create or replace function create_invite(p_space uuid, p_expires_in_days integer, p_max_uses integer) returns space_invites
language plpgsql security definer set search_path = public as $$
declare s spaces := require_space(p_space, 'invites.manage', true); i space_invites;
begin
  insert into space_invites (space_id, code, created_by, expires_at, max_uses)
  values (p_space, generate_invite_code(s.name), auth.uid(),
          case when p_expires_in_days is null then null else now() + make_interval(days => p_expires_in_days) end, p_max_uses)
  returning * into i;
  return i;
end $$;

create or replace function revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i space_invites;
begin
  select * into i from space_invites where id = p_invite;
  if not found or not is_space_member(i.space_id) then raise exception 'inviteInvalid' using errcode = 'P0002'; end if;
  perform require_space(i.space_id, 'invites.manage');
  update space_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;

create or replace function decide_join_request(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare jr space_join_requests; s spaces;
begin
  select * into jr from space_join_requests where id = p_request and status = 'pending' for update;
  if not found or not is_space_member(jr.space_id) then raise exception 'joinRequestNotFound' using errcode = 'P0002'; end if;
  s := require_space(jr.space_id, 'members.approve', true);
  update space_join_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now() where id = p_request;
  if p_approve then
    insert into space_memberships (space_id, user_id, role) values (jr.space_id, jr.user_id, 'member') on conflict do nothing;
  end if;
  -- The requester isn't a member (yet), so this bypasses Space-level muting on purpose.
  insert into notifications (user_id, space_id, actor_id, type, priority, title, body, params)
  values (jr.user_id, s.id, auth.uid(), case when p_approve then 'join_approved' else 'join_rejected' end::notification_type,
          'membership', s.name || ': ' || case when p_approve then 'You''re in!' else 'Join request declined' end,
          case when p_approve then 'You can now share purchases in ' || s.name || '.' else 'Your request to join ' || s.name || ' was declined.' end,
          jsonb_build_object('space', s.name));
end $$;

create or replace function set_member_role(p_space uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare target text;
begin
  perform require_space(p_space, 'members.setRole', true);
  select role into target from space_memberships where space_id = p_space and user_id = p_user for update;
  if target is null then raise exception 'notAMember' using errcode = 'P0002'; end if;
  if p_user = auth.uid() or target = 'owner' or p_role not in ('admin', 'member') then
    raise exception 'cantChangeRole' using errcode = '42501';
  end if;
  update space_memberships set role = p_role where space_id = p_space and user_id = p_user;
  perform notify_space(array[p_user], 'role_changed', p_space, null, auth.uid(), 'Your role changed', 'Your role changed.', jsonb_build_object('role', p_role));
end $$;

create or replace function remove_member(p_space uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mine text := space_role(p_space); target text; s spaces := require_space(p_space, 'members.remove');
begin
  select role into target from space_memberships where space_id = p_space and user_id = p_user for update;
  if target is null then raise exception 'notAMember' using errcode = 'P0002'; end if;
  if p_user = auth.uid() or (case mine when 'owner' then 3 when 'admin' then 2 else 1 end) <= (case target when 'owner' then 3 when 'admin' then 2 else 1 end) then
    raise exception 'cantRemoveMember' using errcode = '42501';
  end if;
  perform release_member(p_space, p_user, auth.uid());
  insert into notifications (user_id, space_id, actor_id, type, priority, title, body, params)
  values (p_user, p_space, auth.uid(), 'member_removed', 'membership', s.name || ': Removed from Space',
          'You were removed from ' || s.name || '.', jsonb_build_object('space', s.name));
end $$;

create or replace function transfer_ownership(p_space uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space, 'ownership.transfer', true);
  if p_user = auth.uid() or not exists (select 1 from space_memberships where space_id = p_space and user_id = p_user) then
    raise exception 'notAMember' using errcode = 'P0002';
  end if;
  update space_memberships set role = 'admin' where space_id = p_space and user_id = auth.uid();
  update space_memberships set role = 'owner' where space_id = p_space and user_id = p_user;
  perform notify_space(array[p_user], 'role_changed', p_space, null, auth.uid(), 'You''re the owner now',
    'Ownership of the Space was transferred to you.', jsonb_build_object('role', 'owner'));
end $$;

create or replace function set_space_level(p_space uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_space(p_space);
  delete from space_notification_prefs where user_id = auth.uid() and space_id = p_space;
  if p_level in ('important', 'muted') then
    insert into space_notification_prefs (user_id, space_id, level) values (auth.uid(), p_space, p_level);
  end if;
end $$;

-- ════════════════════════════ Request RPCs (Space-aware) ════════════════════════════

drop function if exists create_request(uuid, text, text, item_category, text, integer, share_mode, integer, text, integer, timestamptz, text, text);

create or replace function create_request(
  p_space uuid, p_item_name text, p_description text, p_category item_category, p_image_url text,
  p_total_price_cents integer, p_share_mode share_mode, p_total_units integer, p_unit_label text,
  p_creator_units integer, p_deadline timestamptz, p_store text, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  s spaces := require_space(p_space, 'request.create', true);
  v_total integer := case when p_share_mode = 'percent' then 100 else p_total_units end;
  v_max integer := case p_share_mode::text when 'percent' then 100 when 'quantity' then 1000 when 'equal' then 50 else 100000 end;
  r sharing_requests;
  v_remaining integer;
begin
  if length(trim(coalesce(p_item_name, ''))) = 0 then raise exception 'nameRequired'; end if;
  if p_total_price_cents is null or p_total_price_cents <= 0 then raise exception 'priceRequired'; end if;
  if v_total < 2 then raise exception 'unitsMin'; end if;
  if v_total > v_max then raise exception 'unitsMax'; end if;
  if p_creator_units < 1 or p_creator_units >= v_total then raise exception 'creatorShare'; end if;
  if p_deadline <= now() then raise exception 'deadlineFuture'; end if;

  insert into sharing_requests (space_id, creator_id, item_name, description, category, image_url,
    total_price_cents, currency, share_mode, total_units, unit_label, deadline, store, notes)
  values (p_space, auth.uid(), trim(p_item_name), coalesce(trim(p_description), ''), p_category, p_image_url,
    p_total_price_cents, s.currency, p_share_mode, v_total,
    case p_share_mode::text when 'percent' then '%' when 'weight' then 'g' when 'volume' then 'ml' when 'equal' then 'portions'
      else coalesce(nullif(trim(p_unit_label), ''), 'units') end,
    p_deadline, nullif(trim(p_store), ''), nullif(trim(p_notes), ''))
  returning * into r;
  insert into request_participants (request_id, user_id, units, is_creator) values (r.id, auth.uid(), p_creator_units, true);

  v_remaining := v_total - p_creator_units;
  perform notify_space(space_member_ids(p_space), 'new_request', p_space, r.id, auth.uid(), 'New sharing request',
    first_name(auth.uid()) || ' wants to buy ' || r.item_name || '.',
    jsonb_build_object('actor', first_name(auth.uid()), 'item', r.item_name, 'units', v_remaining, 'mode', r.share_mode,
      'unit', r.unit_label, 'cost', round(r.total_price_cents::numeric * v_remaining / v_total)::int, 'currency', r.currency),
    r.category, 'new:' || r.id);
  return r.id;
end $$;

create or replace function join_request(p_request uuid, p_units integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  r sharing_requests := lock_request(p_request, 'request.join', true);
  v_existing request_participants;
  v_others integer;
  v_remaining integer;
  name text := first_name(auth.uid());
begin
  if r.status <> 'open' then raise exception 'notOpen' using errcode = 'P0001'; end if;
  if r.deadline <= now() then raise exception 'deadlinePassed' using errcode = 'P0001'; end if;
  if p_units is null or p_units < 1 then raise exception 'unitsInvalid'; end if;

  select * into v_existing from request_participants where request_id = p_request and user_id = auth.uid();
  select coalesce(sum(units), 0) into v_others from request_participants where request_id = p_request and user_id <> auth.uid();
  if v_existing.is_creator and p_units >= r.total_units then raise exception 'creatorAll'; end if;
  if p_units > r.total_units - v_others then
    if r.total_units - v_others > 0 then raise exception 'onlyAvailable' using errcode = 'P0001'; end if;
    raise exception 'nothingLeft' using errcode = 'P0001';
  end if;

  insert into request_participants (request_id, user_id, units) values (p_request, auth.uid(), p_units)
  on conflict (request_id, user_id) do update set units = excluded.units;

  v_remaining := r.total_units - v_others - p_units;
  perform notify_space(participant_ids(p_request), 'joined', r.space_id, p_request, auth.uid(), name || ' joined ' || r.item_name, name || ' claimed a share.',
    jsonb_build_object('actor', name, 'item', r.item_name, 'units', p_units, 'mode', r.share_mode, 'unit', r.unit_label,
      'cost', round(r.total_price_cents::numeric * p_units / r.total_units)::int, 'currency', r.currency,
      'remaining', v_remaining, 'changed', v_existing.user_id is not null));
  update sharing_requests set updated_at = now(), status = case when v_remaining = 0 then 'fully_matched' else status end where id = p_request;
  if v_remaining = 0 then
    perform notify_space(participant_ids(p_request), 'fully_matched', r.space_id, p_request, null, 'Fully matched! 🎉',
      r.item_name || ' is 100% claimed.', jsonb_build_object('item', r.item_name));
  end if;
end $$;

create or replace function cancel_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request);
begin
  if r.creator_id <> auth.uid() and not role_can(space_role(r.space_id), 'request.moderate') then
    raise exception 'onlyCreatorCancel' using errcode = '42501';
  end if;
  if r.status not in ('open', 'fully_matched', 'purchasing') then raise exception 'alreadyClosed' using errcode = 'P0001'; end if;
  update sharing_requests set status = 'cancelled', updated_at = now() where id = p_request;
  perform notify_space(participant_ids(p_request), 'cancelled', r.space_id, p_request, auth.uid(), 'Request cancelled',
    first_name(auth.uid()) || ' cancelled ' || r.item_name || '.', jsonb_build_object('actor', first_name(auth.uid()), 'item', r.item_name));
end $$;

create or replace function leave_request(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request, 'space.view', true); v_units integer; name text := first_name(auth.uid());
begin
  if r.status not in ('open', 'fully_matched') then raise exception 'cantLeaveNow' using errcode = 'P0001'; end if;
  delete from request_participants where request_id = p_request and user_id = auth.uid() and not is_creator returning units into v_units;
  if v_units is null then raise exception 'notParticipant'; end if;
  update sharing_requests set status = 'open', updated_at = now() where id = p_request;
  perform notify_space(participant_ids(p_request), 'left', r.space_id, p_request, auth.uid(), name || ' left ' || r.item_name,
    'A share is available again.', jsonb_build_object('actor', name, 'item', r.item_name, 'units', v_units, 'mode', r.share_mode, 'unit', r.unit_label));
end $$;

create or replace function start_purchase(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request, 'space.view', true); name text := first_name(auth.uid());
begin
  if not is_participant(p_request) then raise exception 'onlyParticipantsBuy' using errcode = '42501'; end if;
  if r.status <> 'fully_matched' then raise exception 'notMatched' using errcode = 'P0001'; end if;
  update sharing_requests set status = 'purchasing', purchaser_id = auth.uid(), updated_at = now() where id = p_request;
  perform notify_space(participant_ids(p_request), 'purchasing', r.space_id, p_request, auth.uid(), 'Purchase in progress',
    name || ' is buying ' || r.item_name || '.', jsonb_build_object('actor', name, 'item', r.item_name));
end $$;

-- Not blocked by archiving: a purchase in progress must always be completable.
create or replace function complete_purchase(p_request uuid, p_actual_cents integer, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests := lock_request(p_request); p record; buyer text;
begin
  if r.status <> 'purchasing' then raise exception 'notPurchasing' using errcode = 'P0001'; end if;
  if auth.uid() not in (r.purchaser_id, r.creator_id) then raise exception 'onlyBuyerConfirm' using errcode = '42501'; end if;
  if p_actual_cents is null or p_actual_cents <= 0 then raise exception 'amountRequired'; end if;
  insert into purchase_records (request_id, purchaser_id, actual_total_cents, note) values (p_request, r.purchaser_id, p_actual_cents, nullif(trim(p_note), ''));
  update request_participants set has_paid = true where request_id = p_request and user_id = r.purchaser_id;
  update sharing_requests set status = 'completed', updated_at = now() where id = p_request;
  buyer := first_name(r.purchaser_id);
  -- Each participant's exact share is computed client-side from the receipt (largest-remainder split);
  -- the notification carries the total and the participant's units.
  for p in select user_id, units from request_participants where request_id = p_request loop
    perform notify_space(array[p.user_id], 'purchase_confirmed', r.space_id, p_request, auth.uid(), 'Purchase confirmed',
      r.item_name || ' was bought.', jsonb_build_object('item', r.item_name, 'total', p_actual_cents, 'buyer', buyer, 'currency', r.currency,
        'share', round(p_actual_cents::numeric * p.units / r.total_units)::int));
  end loop;
end $$;

create or replace function run_maintenance() returns void
language plpgsql security definer set search_path = public as $$
declare r sharing_requests;
begin
  for r in select * from sharing_requests where status = 'open' and deadline <= now() for update skip locked loop
    update sharing_requests set status = 'expired', updated_at = now() where id = r.id;
    perform notify_space(participant_ids(r.id), 'expired', r.space_id, r.id, null, 'Request expired',
      r.item_name || ' reached its deadline before it was fully matched.', jsonb_build_object('item', r.item_name));
  end loop;
  for r in select * from sharing_requests where status = 'open' and not deadline_reminder_sent
           and deadline <= now() + interval '1 hour' for update skip locked loop
    update sharing_requests set deadline_reminder_sent = true where id = r.id;
    perform notify_space(participant_ids(r.id), 'deadline_soon', r.space_id, r.id, null, 'Deadline in under an hour ⏰',
      r.item_name || ' still has unclaimed shares.',
      jsonb_build_object('item', r.item_name, 'mode', r.share_mode, 'unit', r.unit_label,
        'units', r.total_units - (select coalesce(sum(units), 0) from request_participants where request_id = r.id)),
      null, 'deadline:' || r.id);
  end loop;
end $$;

create or replace function on_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r sharing_requests;
begin
  select * into r from sharing_requests where id = new.request_id;
  perform notify_space(participant_ids(new.request_id), 'message', r.space_id, new.request_id, new.user_id,
    first_name(new.user_id) || ' · ' || r.item_name, left(new.body, 120),
    jsonb_build_object('actor', first_name(new.user_id), 'item', r.item_name, 'text', left(new.body, 120)));
  return new;
end $$;

-- Chat: only participants of requests in Spaces they still belong to can post.
drop policy if exists "messages: participants post" on request_messages;
create policy "messages: participants post" on request_messages for insert with check (
  user_id = auth.uid() and is_participant(request_id)
  and exists (select 1 from sharing_requests r join spaces s on s.id = r.space_id
              where r.id = request_id and is_space_member(r.space_id) and s.archived_at is null)
);

-- Daily digests (call from pg_cron together with run_maintenance()).
create or replace function send_digests() returns void
language plpgsql security definer set search_path = public as $$
declare pr notification_prefs; q record; s spaces;
begin
  for pr in select * from notification_prefs where frequency = 'digest'
            and extract(hour from now() at time zone time_zone) >= digest_hour
            and (last_digest_on is null or last_digest_on < (now() at time zone time_zone)::date) loop
    for q in select space_id, count(*) as n from digest_queue where user_id = pr.user_id group by space_id loop
      select * into s from spaces where id = q.space_id;
      continue when not exists (select 1 from space_memberships where space_id = q.space_id and user_id = pr.user_id);
      insert into notifications (user_id, space_id, type, priority, title, body, params)
      values (pr.user_id, q.space_id, 'digest', 'discovery', s.name || ': Your daily digest',
              q.n || ' new sharing requests today.', jsonb_build_object('space', s.name, 'count', q.n));
    end loop;
    delete from digest_queue where user_id = pr.user_id;
    update notification_prefs set last_digest_on = (now() at time zone time_zone)::date where user_id = pr.user_id;
  end loop;
end $$;

-- ════════════════════════════ Row Level Security ════════════════════════════

drop policy if exists "spaces: read own" on spaces;
drop policy if exists "memberships: read own space" on space_memberships;

-- Members read their Spaces; discoverable, non-archived Spaces are readable by any signed-in user
-- (only public fields exist on this table — requests/members live elsewhere and stay members-only).
create policy "spaces: read member or discoverable" on spaces for select
  using (is_space_member(id) or (visibility = 'discoverable' and archived_at is null and auth.uid() is not null));
create policy "memberships: read own space" on space_memberships for select using (is_space_member(space_id));

alter table space_invites enable row level security;
create policy "invites: managers read" on space_invites for select using (role_can(space_role(space_id), 'invites.manage'));

alter table space_join_requests enable row level security;
create policy "join requests: own or managers" on space_join_requests for select
  using (user_id = auth.uid() or role_can(space_role(space_id), 'members.approve'));

alter table invite_attempts enable row level security; -- no policies: only SECURITY DEFINER functions touch it

alter table space_notification_prefs enable row level security;
create policy "space prefs: own" on space_notification_prefs for select using (user_id = auth.uid());

alter table digest_queue enable row level security; -- server-only

alter table favorite_items enable row level security;
create policy "favorites: own" on favorite_items for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Profiles: visible to people who share at least one Space.
drop policy if exists "profiles: read co-members" on profiles;
create policy "profiles: read co-members" on profiles for select using (
  id = auth.uid() or exists (
    select 1 from space_memberships a join space_memberships b on a.space_id = b.space_id
    where a.user_id = auth.uid() and b.user_id = profiles.id)
  or exists (select 1 from space_join_requests j where j.user_id = profiles.id and role_can(space_role(j.space_id), 'members.approve'))
);

grant execute on function
  create_space, update_space, set_space_archived, delete_space, leave_space,
  preview_invite, join_with_code, request_to_join, create_invite, revoke_invite, decide_join_request,
  set_member_role, remove_member, transfer_ownership, set_space_level,
  create_request(uuid, text, text, item_category, text, integer, share_mode, integer, text, integer, timestamptz, text, text),
  join_request(uuid, integer), cancel_request(uuid), leave_request(uuid), start_purchase(uuid),
  complete_purchase(uuid, integer, text)
to authenticated;
revoke execute on function lookup_invite, release_member, join_space_internal, notify_space, send_digests from public, authenticated;

alter publication supabase_realtime add table spaces, space_memberships, space_invites, space_join_requests, favorite_items;

-- Schedule (requires pg_cron):
--   select cron.schedule('sharebite-maintenance', '* * * * *', 'select run_maintenance(); select send_digests();');
