-- 045_coproduction_end_forgotten_meetings.sql
--
-- A meeting only ends when a facilitator presses "End for all". If everyone
-- just leaves (or closes the tab), it stays "Live now" for ever, and its
-- attendance records stay open, which overstates the video minutes on the
-- moderator dashboard once the meeting is finally ended.
--
-- Every 15 minutes, end live meetings that are well past their planned end:
--   - more than 2 hours after the planned end (start + length), and
--   - nobody has joined in the last hour.
-- Open attendance records are closed at the planned end (or when the person
-- joined, if later), not at the time of the clean-up.
-- Meetings that are still running long are not touched while people keep
-- joining; Zoom itself is not affected (people already in a call stay in it).

create or replace function public.end_forgotten_copro_meetings()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ended int;
begin
  with stale as (
    select m.id,
           coalesce(m.started_at, m.scheduled_for) + make_interval(mins => m.duration_minutes) as planned_end
      from public.copro_meetings m
     where m.status = 'live'
       and now() > coalesce(m.started_at, m.scheduled_for)
                   + make_interval(mins => m.duration_minutes) + interval '2 hours'
       and not exists (
         select 1 from public.copro_meeting_attendance a
          where a.meeting_id = m.id and a.joined_at > now() - interval '1 hour'
       )
  ),
  closed as (
    update public.copro_meeting_attendance a
       set left_at = least(now(), greatest(a.joined_at, s.planned_end))
      from stale s
     where a.meeting_id = s.id and a.left_at is null
    returning a.id
  ),
  ended as (
    update public.copro_meetings m
       set status = 'ended', ended_at = now()
      from stale s
     where m.id = s.id
    returning m.id
  )
  select count(*) into v_ended from ended;
  return v_ended;
end;
$$;

-- Only the database itself (the scheduled job) runs it
revoke all on function public.end_forgotten_copro_meetings() from public, anon, authenticated;

-- Every 15 minutes. Needs pg_cron (already on, migration 043).
select cron.schedule(
  'end-forgotten-copro-meetings',
  '*/15 * * * *',
  $$select public.end_forgotten_copro_meetings()$$
);

-- Tidy anything already forgotten, and show how many were ended
select public.end_forgotten_copro_meetings() as meetings_ended_now;
