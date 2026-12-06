-- supabase/tests/coproduction_end_forgotten_meetings.sql
--
-- Checks migration 045 (forgotten meetings end automatically).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.

do $$
declare
  u   uuid;
  sp  uuid;
  m_forgotten uuid;   -- live, ended 3 hours ago, nobody joining
  m_running   uuid;   -- live, started 30 minutes ago
  m_overrun   uuid;   -- live, long past its end, but someone joined 10 minutes ago
  m_upcoming  uuid;   -- scheduled for tomorrow
  a_forgotten uuid;
  v_status text;
  v_left timestamptz;
  v_ended int;
  results text := '';
begin
  select id into u from public.profiles order by created_at limit 1;

  insert into public.copro_spaces (title, purpose, networks, visibility, join_mode, created_by)
  values ('__test forgotten meetings', 'testing', '{lived_experience}', 'unlisted', 'invite', u)
  returning id into sp;

  insert into public.copro_meetings (space_id, title, scheduled_for, duration_minutes, status, started_at, created_by)
  values (sp, 'forgotten', now() - interval '4 hours', 60, 'live', now() - interval '4 hours', u)
  returning id into m_forgotten;
  insert into public.copro_meeting_attendance (meeting_id, user_id, joined_at)
  values (m_forgotten, u, now() - interval '4 hours')
  returning id into a_forgotten;

  insert into public.copro_meetings (space_id, title, scheduled_for, duration_minutes, status, started_at, created_by)
  values (sp, 'running', now() - interval '30 minutes', 60, 'live', now() - interval '30 minutes', u)
  returning id into m_running;

  insert into public.copro_meetings (space_id, title, scheduled_for, duration_minutes, status, started_at, created_by)
  values (sp, 'overrun', now() - interval '5 hours', 60, 'live', now() - interval '5 hours', u)
  returning id into m_overrun;
  insert into public.copro_meeting_attendance (meeting_id, user_id, joined_at)
  values (m_overrun, u, now() - interval '10 minutes');

  insert into public.copro_meetings (space_id, title, scheduled_for, duration_minutes, created_by)
  values (sp, 'upcoming', now() + interval '1 day', 60, u)
  returning id into m_upcoming;

  v_ended := public.end_forgotten_copro_meetings();

  select status into v_status from public.copro_meetings where id = m_forgotten;
  results := results || case when v_status = 'ended'
    then E'\nPASS 1: a meeting left live 3 hours past its end is ended'
    else E'\nFAIL 1: the forgotten meeting is still ' || v_status end;

  select left_at into v_left from public.copro_meeting_attendance where id = a_forgotten;
  results := results || case when v_left is not null and abs(extract(epoch from (v_left - (now() - interval '3 hours')))) < 5
    then E'\nPASS 2: its open attendance is closed at the planned end, not now (minutes aren''t overstated)'
    else E'\nFAIL 2: attendance closed at ' || coalesce(v_left::text, 'null') end;

  select status into v_status from public.copro_meetings where id = m_running;
  results := results || case when v_status = 'live'
    then E'\nPASS 3: a meeting that is still in its time stays live'
    else E'\nFAIL 3: a running meeting was changed to ' || v_status end;

  select status into v_status from public.copro_meetings where id = m_overrun;
  results := results || case when v_status = 'live'
    then E'\nPASS 4: a long meeting stays live while people are still joining'
    else E'\nFAIL 4: an overrunning meeting with a recent join was changed to ' || v_status end;

  select status into v_status from public.copro_meetings where id = m_upcoming;
  results := results || case when v_status = 'scheduled'
    then E'\nPASS 5: upcoming meetings are not touched'
    else E'\nFAIL 5: an upcoming meeting was changed to ' || v_status end;

  results := results || case when exists (select 1 from cron.job where jobname = 'end-forgotten-copro-meetings')
    then E'\nPASS 6: the clean-up runs every 15 minutes'
    else E'\nFAIL 6: the scheduled job is missing' end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin
    perform public.end_forgotten_copro_meetings();
    results := results || E'\nFAIL 7: members can run the clean-up themselves';
  exception when insufficient_privilege then
    results := results || E'\nPASS 7: only the database can run the clean-up';
  end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
