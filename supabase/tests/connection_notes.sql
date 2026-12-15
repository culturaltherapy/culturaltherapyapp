-- supabase/tests/connection_notes.sql
--
-- Checks migration 061 (a note with connection requests).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- request, notification or report is really made. Every line should say PASS.

do $$
declare
  a uuid;   -- asks to connect
  b uuid;   -- receives the request
  m uuid;   -- a moderator
  c uuid;
  r uuid;
  n int;
  msg text;
  results text := '';
begin
  select x.id, y.id into a, b
    from public.profiles x, public.profiles y
   where x.id <> y.id
     and not coalesce(x.is_moderator, false) and not coalesce(y.is_moderator, false)
     and not exists (select 1 from public.connections cc
                      where cc.status in ('pending', 'accepted')
                        and cc.pair_a = least(x.id, y.id) and cc.pair_b = greatest(x.id, y.id))
   limit 1;
  select id into m from public.profiles where is_moderator and id not in (a, b) limit 1;
  if a is null or m is null then raise exception 'TEST NOT RUN: needs two members who are not connected, and a moderator'; end if;

  -- 1) A request with a note
  insert into public.connections (requester_id, recipient_id, message)
  values (a, b, '  I loved your answer about home. Would be good to connect.  ') returning id into c;
  select message into msg from public.connections where id = c;
  results := results || case when msg = 'I loved your answer about home. Would be good to connect.'
    then E'\nPASS 1: the note is saved (without stray spaces)'
    else E'\nFAIL 1: the note was saved as "' || coalesce(msg, 'nothing') || '"' end;

  select count(*) into n from public.notifications
   where user_id = b and kind = 'connection_request' and ref_id = c and payload->>'message' = msg;
  results := results || case when n = 1
    then E'\nPASS 2: the other person''s notification includes the note'
    else E'\nFAIL 2: the notification didn''t include the note' end;

  -- 2) Too long
  begin
    insert into public.connections (requester_id, recipient_id, message)
    values (b, a, repeat('x', 201));
    results := results || E'\nFAIL 3: a 201-character note was accepted';
  exception when check_violation then
    results := results || E'\nPASS 3: notes are limited to 200 characters';
  end;

  -- 3) Can't be changed after sending
  update public.connections set message = 'changed' where id = c;
  select message into msg from public.connections where id = c;
  results := results || case when msg <> 'changed'
    then E'\nPASS 4: the note can''t be changed after it''s sent'
    else E'\nFAIL 4: the note was changed' end;

  -- Accepting still works
  update public.connections set status = 'accepted', responded_at = now() where id = c;
  select count(*) into n from public.connections where id = c and status = 'accepted';
  results := results || case when n = 1
    then E'\nPASS 5: accepting a request still works'
    else E'\nFAIL 5: the request couldn''t be accepted' end;

  -- 4) Moderators only see it once reported
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.connections where id = c;
  results := results || case when n = 0
    then E'\nPASS 6: moderators can''t see connection requests that haven''t been reported'
    else E'\nFAIL 6: a moderator could see an unreported request' end;
  perform set_config('role', 'postgres', true);

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.file_mod_report('message', 'connections', c, 'abuse', 'normal', 'test');
  select count(*) into n from public.mod_reports where id = r and subject_user_id = a;
  results := results || case when n = 1
    then E'\nPASS 7: a reported note is about the person who sent it'
    else E'\nFAIL 7: the report''s subject is wrong' end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.connections where id = c;
  results := results || case when n = 1
    then E'\nPASS 8: once reported, moderators can read it'
    else E'\nFAIL 8: the moderator couldn''t read the reported request' end;
  perform set_config('role', 'postgres', true);

  raise exception E'Connection notes test results (all changes undone):%', results;
end $$;
