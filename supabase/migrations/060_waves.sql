-- 060: Waves, a friendly hello to members you're not connected with yet.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/waves.sql
--
-- Decided by the team (2026-12-15):
--   - Wave from a member's profile, when you're not connected.
--   - If they wave back, you've waved at each other: both are prompted to
--     connect with one tap. Messaging still needs an accepted connection.
--   - One wave per person (again after 30 days only if they haven't
--     answered), and at most 20 waves a day.
--   - Members can turn off "Let people wave at me" in Edit profile.
--     Blocked members can never wave, either way.

-- 1) The setting
alter table public.profiles
  add column if not exists accepts_waves boolean not null default true;

-- 2) Waves: one row per sender → recipient
create table if not exists public.waves (
  sender_id    uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  waved_back_at timestamptz,
  primary key (sender_id, recipient_id),
  check (sender_id <> recipient_id)
);
create index if not exists waves_recipient_idx on public.waves (recipient_id, created_at desc);
create index if not exists waves_sender_recent_idx on public.waves (sender_id, created_at desc);
alter table public.waves enable row level security;
drop policy if exists "waves_select_own" on public.waves;
create policy "waves_select_own" on public.waves
  for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid());
revoke insert, update, delete on public.waves from anon, authenticated;

-- 3) Notification kinds
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in (
    'tribe_request_received',
    'tribe_invitation',
    'tribe_accepted',
    'thread_reply',
    'connection_request',
    'connection_accepted',
    'direct_message',
    'post_comment',
    'post_like',
    'media_comment',
    'media_like',
    'prompt_comment',
    'prompt_like',
    'report_received',
    'report_crisis',
    'mod_call_missed',
    'copro_request_received',
    'copro_invitation',
    'copro_accepted',
    'copro_decision_open',
    'copro_meeting_scheduled',
    'room_suggestion_received',
    'room_suggestion_approved',
    'room_suggestion_declined',
    'profile_viewed',
    'wave_received',
    'wave_back'
  ));

-- 4) Wave at someone. Returns what happened:
--   'sent'          the wave was sent
--   'mutual'        they'd already waved at you: you've waved at each other
--   'already_waved' you waved in the last 30 days (or they already answered)
--   'daily_limit'   20 waves in the last 24 hours
--   'connected'     you're already connected, or a request is waiting
--   'not_allowed'   they've turned waves off, have left, or you can't see each other
create or replace function public.send_wave(p_target uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine public.waves;
  theirs public.waves;
  n int;
begin
  if me is null or p_target is null or me = p_target then return 'not_allowed'; end if;
  if not exists (select 1 from public.profiles where id = p_target and accepts_waves and deactivated_at is null) then
    return 'not_allowed';
  end if;
  if exists (select 1 from public.profiles where id = me and deactivated_at is not null) then return 'not_allowed'; end if;
  -- Same network, and neither has blocked the other
  if not public.shares_network_or_discoverable(me, p_target) then return 'not_allowed'; end if;

  if exists (select 1 from public.connections
              where status in ('pending', 'accepted')
                and pair_a = least(me, p_target) and pair_b = greatest(me, p_target)) then
    return 'connected';
  end if;

  select * into mine from public.waves where sender_id = me and recipient_id = p_target;
  select * into theirs from public.waves where sender_id = p_target and recipient_id = me;

  if mine.sender_id is not null
     and (mine.waved_back_at is not null or mine.created_at > now() - interval '30 days') then
    return 'already_waved';
  end if;

  select count(*) into n from public.waves where sender_id = me and created_at > now() - interval '1 day';
  if n >= 20 then return 'daily_limit'; end if;

  -- Answering their wave
  if theirs.sender_id is not null and theirs.waved_back_at is null then
    insert into public.waves as w (sender_id, recipient_id, waved_back_at)
    values (me, p_target, now())
    on conflict (sender_id, recipient_id) do update set created_at = now(), waved_back_at = now();
    update public.waves set waved_back_at = now() where sender_id = p_target and recipient_id = me;
    insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id)
    values (p_target, 'wave_back', me, 'profile', me);
    return 'mutual';
  end if;

  insert into public.waves as w (sender_id, recipient_id)
  values (me, p_target)
  on conflict (sender_id, recipient_id) do update set created_at = now(), waved_back_at = null;
  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id)
  values (p_target, 'wave_received', me, 'profile', me);
  return 'sent';
end;
$$;
revoke all on function public.send_wave(uuid) from public, anon;
grant execute on function public.send_wave(uuid) to authenticated;
