-- Internationalization support.
-- 1) Members store their preferred UI language on their profile so it follows them across devices.
-- 2) Notifications carry structured params so each client renders them in its reader's language.
--    The existing English title/body remain as a fallback for clients that don't know a type.

alter table profiles
  add column if not exists locale text check (locale in ('en', 'fa', 'de'));

alter table notifications
  add column if not exists params jsonb;

-- notify_users with params. The old 6-argument version keeps working (params = null → English fallback).
create or replace function notify_users(
  p_recipients uuid[], p_type notification_type, p_request uuid, p_actor uuid, p_title text, p_body text, p_params jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, request_id, actor_id, type, title, body, params)
  select distinct r.uid, p_request, p_actor, p_type, p_title, p_body, p_params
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

-- Translatable params for the most common notifications. Other types fall back to English text.
create or replace function on_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_item text := (select item_name from sharing_requests where id = new.request_id);
begin
  perform notify_users(participant_ids(new.request_id), 'message', new.request_id, new.user_id,
    first_name(new.user_id) || ' · ' || v_item, left(new.body, 120),
    jsonb_build_object('actor', first_name(new.user_id), 'item', v_item, 'text', left(new.body, 120)));
  return new;
end $$;
