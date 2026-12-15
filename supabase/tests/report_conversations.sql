-- supabase/tests/report_conversations.sql
--
-- Checks migration 059 (reporting a whole conversation).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- report is really filed and no moderator is notified. Every line should
-- say PASS.

do $$
declare
  a uuid;   -- reports the conversation
  b uuid;   -- the other person in it
  x uuid;   -- someone outside it (not a moderator)
  m uuid;   -- a moderator
  t uuid;
  r uuid;
  n int;
  msgs int;
  s uuid;
  results text := '';
begin
  select th.user_a, th.user_b, th.id into a, b, t
    from public.dm_threads th
   where not public.is_moderator(th.user_a) and not public.is_moderator(th.user_b)
   limit 1;
  if t is null then raise exception 'TEST NOT RUN: needs a conversation between two members who are not moderators'; end if;
  select id into x from public.profiles where id not in (a, b) and not coalesce(is_moderator, false) limit 1;
  select id into m from public.profiles where is_moderator and id not in (a, b) limit 1;
  if x is null or m is null then raise exception 'TEST NOT RUN: needs another member and a moderator'; end if;

  insert into public.dm_messages (thread_id, sender_id, body) values (t, b, 'Report test: before');
  select count(*) into msgs from public.dm_messages where thread_id = t;

  -- 1) a reports the conversation
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.file_mod_report('thread', 'dm_threads', t, 'safety', 'normal', 'test');

  select count(*) into n from public.mod_report_messages where report_id = r;
  results := results || case when n = msgs
    then E'\nPASS 1: the whole conversation is copied into the report (' || n || ' messages)'
    else E'\nFAIL 1: expected ' || msgs || ' messages in the copy, got ' || n end;

  select subject_user_id into s from public.mod_reports where id = r;
  results := results || case when s = b
    then E'\nPASS 2: the report is about the other person'
    else E'\nFAIL 2: the report''s subject is wrong' end;

  -- 2) Later messages stay out of the copy
  insert into public.dm_messages (thread_id, sender_id, body) values (t, b, 'Report test: after');
  select count(*) into n from public.mod_report_messages where report_id = r;
  results := results || case when n = msgs
    then E'\nPASS 3: messages sent after the report aren''t in the copy'
    else E'\nFAIL 3: the copy changed after the report' end;

  -- 3) The other person isn't told
  select count(*) into n from public.notifications where user_id = b and ref_kind = 'mod_report' and ref_id = r;
  results := results || case when n = 0
    then E'\nPASS 4: the other person isn''t told'
    else E'\nFAIL 4: the other person got a notification' end;
  select count(*) into n from public.notifications where user_id = m and ref_kind = 'mod_report' and ref_id = r;
  results := results || case when n = 1
    then E'\nPASS 5: moderators are told'
    else E'\nFAIL 5: the moderator wasn''t notified' end;

  -- 4) Someone outside the conversation can't report it
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    perform public.file_mod_report('thread', 'dm_threads', t, 'safety', 'normal', 'test');
    results := results || E'\nFAIL 6: an outsider reported a conversation they''re not in';
  exception when insufficient_privilege then
    results := results || E'\nPASS 6: only people in the conversation can report it';
  end;

  -- 5) Who can read the copy
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.mod_report_messages where report_id = r;
  results := results || case when n = 0
    then E'\nPASS 7: members can''t read the copy'
    else E'\nFAIL 7: a member could read the copy' end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.mod_report_messages where report_id = r;
  results := results || case when n = msgs
    then E'\nPASS 8: moderators can read the copy'
    else E'\nFAIL 8: the moderator couldn''t read the copy' end;
  begin
    update public.mod_report_messages set body = 'changed' where report_id = r;
    get diagnostics n = row_count;
    results := results || case when n = 0
      then E'\nPASS 9: the copy can''t be changed'
      else E'\nFAIL 9: a moderator changed the copy' end;
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: the copy can''t be changed';
  end;
  perform set_config('role', 'postgres', true);

  raise exception E'Conversation report test results (all changes undone):%', results;
end $$;
