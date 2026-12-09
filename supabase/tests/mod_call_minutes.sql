-- supabase/tests/mod_call_minutes.sql
--
-- Checks migration 051 (moderator call minutes count towards the video total).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes the test call. Every line
-- should say PASS.
--
-- Needs a moderator and one other member.

do $$
declare
  m uuid; x uuid;
  before_min bigint; after_min bigint; member_rows int;
  results text := '';
begin
  select id into m from public.profiles where is_moderator order by created_at limit 1;
  select id into x from public.profiles where not is_moderator order by created_at limit 1;
  if m is null or x is null then
    raise exception 'TEST NOT RUN: needs a moderator and another member';
  end if;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select coalesce(sum(participant_minutes) filter (where network = 'moderator_calls'), 0)
    into before_min from public.copro_video_minutes();

  perform set_config('role', 'postgres', true);
  -- A 10-minute call this month: 2 people x 10 minutes = 20 participant-minutes
  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status, created_at, accepted_at, ended_at)
  values (m, x, 'CT-__test' || gen_random_uuid(), 'video', 'ended',
          now() - interval '11 minutes', now() - interval '10 minutes', now());

  perform set_config('role', 'authenticated', true);
  select coalesce(sum(participant_minutes) filter (where network = 'moderator_calls'), 0)
    into after_min from public.copro_video_minutes();
  results := results || case when after_min - before_min = 20
    then E'\nPASS 1: a 10-minute call adds 20 participant-minutes'
    else E'\nFAIL 1: the call added ' || (after_min - before_min) || ' minutes, expected 20' end;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into member_rows from public.copro_video_minutes();
  results := results || case when member_rows = 0
    then E'\nPASS 2: only moderators see video minutes'
    else E'\nFAIL 2: a member can see video minutes' end;

  raise exception E'Moderator call minutes test results (all changes undone):%', results;
end $$;
