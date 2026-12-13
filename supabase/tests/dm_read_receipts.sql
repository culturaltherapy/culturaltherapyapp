-- supabase/tests/dm_read_receipts.sql
--
-- Checks migration 058 (read receipts and "typing…" in direct messages).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- message is really sent. Every line should say PASS.

do $$
declare
  a uuid;   -- sends messages
  b uuid;   -- reads them
  x uuid;   -- someone outside the conversation
  t uuid;
  m1 uuid;
  m2 uuid;
  n int;
  ok boolean;
  results text := '';
begin
  select user_a, user_b, id into a, b, t from public.dm_threads limit 1;
  if t is null then raise exception 'TEST NOT RUN: needs at least one conversation'; end if;
  select id into x from public.profiles where id not in (a, b) limit 1;
  update public.profiles set show_read_receipts = true where id in (a, b);
  -- Start with everything in the conversation read, so only test messages count
  insert into public.dm_reads (thread_id, user_id, last_read_at) values (t, b, now() - interval '1 second')
    on conflict (thread_id, user_id) do update set last_read_at = now() - interval '1 second';

  insert into public.dm_messages (thread_id, sender_id, body) values (t, a, 'Receipt test 1') returning id into m1;

  -- 1) b has one unread
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select unread into n from public.my_dm_unread_counts() where thread_id = t;
  results := results || case when n = 1
    then E'\nPASS 1: a new message shows as unread'
    else E'\nFAIL 1: expected 1 unread, got ' || coalesce(n::text, 'none') end;

  -- 2) b reads it, both have receipts on → a sees "Seen"
  perform public.mark_dm_thread_read(t);
  select seen_at is not null into ok from public.dm_messages where id = m1;
  results := results || case when ok
    then E'\nPASS 2: with receipts on for both, the sender sees it was read'
    else E'\nFAIL 2: the message wasn''t marked seen' end;
  select count(*) into n from public.my_dm_unread_counts() where thread_id = t;
  results := results || case when n = 0
    then E'\nPASS 3: reading clears the unread count'
    else E'\nFAIL 3: still unread after reading' end;

  -- 3) b turns receipts off: the next message is read but not shown as seen
  update public.profiles set show_read_receipts = false where id = b;
  insert into public.dm_messages (thread_id, sender_id, body) values (t, a, 'Receipt test 2') returning id into m2;
  perform public.mark_dm_thread_read(t);
  select seen_at is null into ok from public.dm_messages where id = m2;
  results := results || case when ok
    then E'\nPASS 4: with the reader''s receipts off, the sender can''t tell it was read'
    else E'\nFAIL 4: a message was marked seen with receipts off' end;
  select count(*) into n from public.my_dm_unread_counts() where thread_id = t;
  results := results || case when n = 0
    then E'\nPASS 5: unread counts still work with receipts off'
    else E'\nFAIL 5: still unread with receipts off' end;
  update public.profiles set show_read_receipts = true where id = b;

  -- 4) The sender turns receipts off: they don't get them either
  update public.profiles set show_read_receipts = false where id = a;
  update public.dm_messages set seen_at = null where id = m2;
  perform public.mark_dm_thread_read(t);
  select seen_at is null into ok from public.dm_messages where id = m2;
  results := results || case when ok
    then E'\nPASS 6: with the sender''s receipts off, they don''t see when others read'
    else E'\nFAIL 6: the sender got a receipt with theirs off' end;
  update public.profiles set show_read_receipts = true where id = a;

  -- 5) Someone outside the conversation can't mark it read
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  perform public.mark_dm_thread_read(t);
  select count(*) into n from public.dm_reads where thread_id = t and user_id = x;
  results := results || case when n = 0
    then E'\nPASS 7: people outside the conversation can''t touch it'
    else E'\nFAIL 7: an outsider marked the conversation read' end;

  -- 6) Typing channel: only the two people
  select public.is_dm_participant(public.dm_topic_thread('dm-typing:' || t)) into ok;
  results := results || case when not ok
    then E'\nPASS 8: outsiders can''t join the typing channel'
    else E'\nFAIL 8: an outsider could join the typing channel' end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select public.is_dm_participant(public.dm_topic_thread('dm-typing:' || t)) into ok;
  results := results || case when ok
    then E'\nPASS 9: the people in the conversation can'
    else E'\nFAIL 9: a participant couldn''t join the typing channel' end;

  -- 7) Messages can't be edited directly, even by someone in the conversation
  perform set_config('role', 'authenticated', true);
  update public.dm_messages set body = 'changed' where id = m1;
  get diagnostics n = row_count;
  perform set_config('role', 'postgres', true);
  results := results || case when n = 0
    then E'\nPASS 10: messages can''t be changed directly any more'
    else E'\nFAIL 10: a message body could be changed' end;

  raise exception E'Read receipts test results (all changes undone):%', results;
end $$;
