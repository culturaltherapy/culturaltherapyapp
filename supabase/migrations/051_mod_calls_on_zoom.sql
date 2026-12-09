-- 051: Moderator calls move from Jitsi to Zoom (the same Video SDK account
-- as co-production meetings), so their minutes count towards the monthly
-- video total moderators see on /admin/moderation.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/mod_call_minutes.sql
--
-- A call's minutes: from when the member accepted until it ended, for the
-- two people on it. A call nobody ended (e.g. a closed tab) counts at most
-- 2 hours, the length of a call pass. Shown as its own row, 'moderator_calls'.

create or replace function public.copro_video_minutes(p_month date default date_trunc('month', now())::date)
returns table (network text, participant_minutes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(s.networks[1]::text, 'unknown') as network,
         coalesce(sum(greatest(0, extract(epoch from (
           least(coalesce(a.left_at, least(now(), a.joined_at + interval '4 hours')),
                 date_trunc('month', p_month) + interval '1 month')
           - greatest(a.joined_at, date_trunc('month', p_month))
         )) / 60))::bigint, 0) as participant_minutes
    from public.copro_meeting_attendance a
    join public.copro_meetings m on m.id = a.meeting_id
    join public.copro_spaces s on s.id = m.space_id
   where public.is_moderator(auth.uid())
     and a.joined_at < date_trunc('month', p_month) + interval '1 month'
     and coalesce(a.left_at, now()) > date_trunc('month', p_month)
   group by 1
  union all
  select 'moderator_calls',
         coalesce(sum(2 * greatest(0, extract(epoch from (
           least(coalesce(c.ended_at, least(now(), c.accepted_at + interval '2 hours')),
                 c.accepted_at + interval '2 hours',
                 date_trunc('month', p_month) + interval '1 month')
           - greatest(c.accepted_at, date_trunc('month', p_month))
         )) / 60))::bigint, 0)
    from public.mod_calls c
   where public.is_moderator(auth.uid())
     and c.accepted_at is not null
     and c.accepted_at < date_trunc('month', p_month) + interval '1 month'
     and coalesce(c.ended_at, now()) > date_trunc('month', p_month)
  having count(*) > 0;
$$;

grant execute on function public.copro_video_minutes(date) to authenticated;
