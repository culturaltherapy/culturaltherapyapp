-- supabase/tests/dm_voice_notes.sql
--
-- Checks migration 062 (voice notes in direct messages).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- message, file, notification or report is really made. Every line should
-- say PASS.

do $$
declare
  a uuid;   -- sends a voice note
  b uuid;   -- the other person
  x uuid;   -- someone outside the conversation (not a moderator)
  m uuid;   -- a moderator
  t uuid;
  f text;
  r uuid;
  n int;
  ex text;
  results text := '';
begin
  select th.user_a, th.user_b, th.id into a, b, t
    from public.dm_threads th
   where public.are_connected(th.user_a, th.user_b)
     and not public.is_moderator(th.user_a) and not public.is_moderator(th.user_b)
   limit 1;
  if t is null then raise exception 'TEST NOT RUN: needs a conversation between two connected members who are not moderators'; end if;
  select id into x from public.profiles where id not in (a, b) and not coalesce(is_moderator, false) limit 1;
  select id into m from public.profiles where is_moderator and id not in (a, b) limit 1;
  if x is null or m is null then raise exception 'TEST NOT RUN: needs another member and a moderator'; end if;
  f := t::text || '/' || a::text || '/test-voice-note.webm';

  select count(*) into n from storage.buckets where id = 'dm-media' and not public;
  results := results || case when n = 1
    then E'\nPASS 1: the dm-media bucket exists and is private'
    else E'\nFAIL 1: the dm-media bucket is missing or public' end;

  -- 1) A voice note with no words
  insert into storage.objects (bucket_id, name, owner) values ('dm-media', f, a);
  insert into public.dm_messages (thread_id, sender_id, body, media_kind, media_path, media_mime, media_duration_s)
  values (t, a, '', 'audio', f, 'audio/webm', 83);
  results := results || E'\nPASS 2: a message can be just a voice note';

  select payload->>'excerpt' into ex from public.notifications
   where user_id = b and kind = 'direct_message' and ref_id = t order by created_at desc limit 1;
  results := results || case when ex = 'Voice note (1:23)'
    then E'\nPASS 3: the notification says "Voice note (1:23)"'
    else E'\nFAIL 3: the notification said "' || coalesce(ex, 'nothing') || '"' end;

  -- 2) Rules on the message
  begin
    insert into public.dm_messages (thread_id, sender_id, body) values (t, a, '   ');
    results := results || E'\nFAIL 4: an empty message was accepted';
  exception when check_violation then
    results := results || E'\nPASS 4: a message still needs words or a voice note';
  end;
  begin
    insert into public.dm_messages (thread_id, sender_id, body, media_kind, media_path)
    values (t, a, '', 'audio', t::text || '/' || b::text || '/not-mine.webm');
    results := results || E'\nFAIL 5: a message could point at the other person''s recording';
  exception when check_violation then
    results := results || E'\nPASS 5: a voice note must be the sender''s own recording';
  end;
  begin
    insert into public.dm_messages (thread_id, sender_id, body, media_kind, media_path, media_duration_s)
    values (t, a, '', 'audio', f, 600);
    results := results || E'\nFAIL 6: a 10-minute voice note was accepted';
  exception when check_violation then
    results := results || E'\nPASS 6: voice notes are limited to 5 minutes';
  end;

  -- 3) Who can play it
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'dm-media' and name = f;
  results := results || case when n = 1
    then E'\nPASS 7: the other person in the conversation can play it'
    else E'\nFAIL 7: the other person couldn''t play it' end;

  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'dm-media' and name = f;
  results := results || case when n = 0
    then E'\nPASS 8: people outside the conversation can''t'
    else E'\nFAIL 8: an outsider could play it' end;

  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'dm-media' and name = f;
  results := results || case when n = 0
    then E'\nPASS 9: moderators can''t play it while the conversation isn''t reported'
    else E'\nFAIL 9: a moderator could play an unreported voice note' end;
  perform set_config('role', 'postgres', true);

  -- 4) Reported: the voice note is in the copy, and moderators can play it
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.file_mod_report('thread', 'dm_threads', t, 'safety', 'normal', 'test');
  select count(*) into n from public.mod_report_messages where report_id = r and media_path = f;
  results := results || case when n = 1
    then E'\nPASS 10: a reported conversation''s copy includes its voice notes'
    else E'\nFAIL 10: the voice note wasn''t in the copy' end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'dm-media' and name = f;
  results := results || case when n = 1
    then E'\nPASS 11: once reported, moderators can play it'
    else E'\nFAIL 11: the moderator couldn''t play the reported voice note' end;
  perform set_config('role', 'postgres', true);

  raise exception E'DM voice notes test results (all changes undone):%', results;
end $$;
