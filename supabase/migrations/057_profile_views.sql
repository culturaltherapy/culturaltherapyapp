-- 057: "Viewed you": members can see who has looked at their profile.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/profile_views.sql
--
-- How it works (decided by the team, 2026-12-13):
--   - Two-way and on by default. A member can turn it off in Edit profile;
--     they then browse profiles privately AND stop seeing who viewed them.
--     A view only counts when both people have it on.
--   - The member gets a bell notification at most once per viewer per day,
--     and can see a "Viewed you" list. No emails.
--   - Moderators' views are never recorded, so safeguarding checks (for
--     example looking into a report) don't alert anyone.
--   - Views are kept until either account is deleted. Each pair of people
--     has one row: when they first and last looked, and how many times.
--   - Someone who's blocked (either way), has left, or no longer shares a
--     network never appears in the list. Turning the setting off also takes
--     your past views out of other people's lists.

-- 1) The setting
alter table public.profiles
  add column if not exists show_profile_views boolean not null default true;

-- 2) Who viewed whom (no direct access: only through the functions below)
create table if not exists public.profile_views (
  viewer_id        uuid not null references public.profiles(id) on delete cascade,
  viewed_id        uuid not null references public.profiles(id) on delete cascade,
  first_viewed_at  timestamptz not null default now(),
  last_viewed_at   timestamptz not null default now(),
  view_count       integer not null default 1,
  last_notified_at timestamptz,
  primary key (viewer_id, viewed_id),
  check (viewer_id <> viewed_id)
);
create index if not exists profile_views_viewed_idx
  on public.profile_views (viewed_id, last_viewed_at desc);
alter table public.profile_views enable row level security;
revoke all on public.profile_views from anon, authenticated;

-- 3) Notification kind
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
    'profile_viewed'
  ));

-- 4) Called by the app when someone opens another member's profile
create or replace function public.record_profile_view(p_target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v uuid := auth.uid();
  notify boolean;
begin
  if v is null or p_target is null or v = p_target then return; end if;
  -- Moderators are never recorded
  if public.is_moderator(v) then return; end if;
  -- Both people must have the setting on, and both accounts be active
  if not exists (select 1 from public.profiles where id = v and show_profile_views and deactivated_at is null) then return; end if;
  if not exists (select 1 from public.profiles where id = p_target and show_profile_views and deactivated_at is null) then return; end if;
  -- Only people who are allowed to see the profile (shared network, not blocked)
  if not public.shares_network_or_discoverable(v, p_target) then return; end if;

  insert into public.profile_views as pv (viewer_id, viewed_id)
  values (v, p_target)
  on conflict (viewer_id, viewed_id) do update
    set last_viewed_at = now(), view_count = pv.view_count + 1;

  -- At most one notification per viewer per day
  update public.profile_views
     set last_notified_at = now()
   where viewer_id = v and viewed_id = p_target
     and (last_notified_at is null or last_notified_at < now() - interval '1 day')
  returning true into notify;

  if notify then
    insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id)
    values (p_target, 'profile_viewed', v, 'profile', v);
  end if;
end;
$$;
revoke all on function public.record_profile_view(uuid) from public, anon;
grant execute on function public.record_profile_view(uuid) to authenticated;

-- 5) The "Viewed you" list
create or replace function public.my_profile_viewers(p_limit integer default 100)
returns table (viewer_id uuid, alias text, avatar_url text, last_viewed_at timestamptz, view_count integer)
language sql
stable
security definer
set search_path = public
as $$
  select pv.viewer_id, p.alias, p.avatar_url, pv.last_viewed_at, pv.view_count
    from public.profile_views pv
    join public.profiles p on p.id = pv.viewer_id
   where pv.viewed_id = auth.uid()
     -- you only see viewers while your own setting is on
     and exists (select 1 from public.profiles me where me.id = auth.uid() and me.show_profile_views)
     and p.show_profile_views
     and p.deactivated_at is null
     and not public.is_moderator(pv.viewer_id)
     and public.shares_network_or_discoverable(auth.uid(), pv.viewer_id)
   order by pv.last_viewed_at desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;
revoke all on function public.my_profile_viewers(integer) from public, anon;
grant execute on function public.my_profile_viewers(integer) to authenticated;
