-- supabase/tests/prompt_media.sql
--
-- Checks migration 056 (voice notes, pictures and videos as prompt answers).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- prompt or file is really created. Every line should say PASS.

do $$
declare
  a uuid;   -- a member who answers a prompt with a voice note
  b uuid;   -- another member in the same network, not in a Tribe with a
  p uuid;
  f text;
  n int;
  pub boolean;
  results text := '';
begin
  select x.id, y.id into a, b
    from public.profiles x, public.profiles y
   where x.id <> y.id
     and not coalesce(x.is_moderator, false) and not coalesce(y.is_moderator, false)
     and public.in_network(x.id, 'lived_experience') and public.in_network(y.id, 'lived_experience')
     and not public.shares_tribe(x.id, y.id) and not public.is_blocked(x.id, y.id)
   limit 1;
  if a is null then raise exception 'TEST NOT RUN: needs two lived experience members who are not in a Tribe together'; end if;
  f := a::text || '/test-voice-note.webm';

  select public into pub from storage.buckets where id = 'prompt-media';
  results := results || case when pub = false
    then E'\nPASS 1: the prompt-media bucket exists and is private'
    else E'\nFAIL 1: the prompt-media bucket is missing or public' end;

  -- A "Heavy" (private) prompt answered with a voice note
  insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network, media_kind, media_path, media_mime, media_duration_s)
  values (a, 'test_media_1', 'Test question', '', 'private', 'lived_experience', 'audio', f, 'audio/webm', 90)
  returning id into p;
  insert into storage.objects (bucket_id, name, owner) values ('prompt-media', f, a);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'prompt-media' and name = f;
  results := results || case when n = 0
    then E'\nPASS 2: another member can''t play a private prompt''s voice note'
    else E'\nFAIL 2: another member could read a private prompt''s file' end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'prompt-media' and name = f;
  results := results || case when n = 1
    then E'\nPASS 3: the member can play their own voice note'
    else E'\nFAIL 3: the owner couldn''t read their own file' end;
  perform set_config('role', 'postgres', true);

  -- Make it a "Light" (public) prompt
  update public.profile_prompts set visibility = 'public' where id = p;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'prompt-media' and name = f;
  results := results || case when n = 1
    then E'\nPASS 4: a Light prompt''s voice note can be played by the network'
    else E'\nFAIL 4: a public prompt''s file wasn''t readable' end;
  perform set_config('role', 'postgres', true);

  -- Hidden by a moderator
  update public.profile_prompts set is_hidden = true where id = p;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from storage.objects where bucket_id = 'prompt-media' and name = f;
  results := results || case when n = 0
    then E'\nPASS 5: hiding the prompt hides its file too'
    else E'\nFAIL 5: a hidden prompt''s file was still readable' end;
  perform set_config('role', 'postgres', true);

  -- Rules on the prompt row
  begin
    insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network, media_kind, media_path)
    values (a, 'test_media_2', 'Test question', '', 'public', 'lived_experience', 'audio', b::text || '/someone-else.webm');
    results := results || E'\nFAIL 6: a prompt could point at someone else''s file';
  exception when check_violation then
    results := results || E'\nPASS 6: a prompt can only use the member''s own files';
  end;

  begin
    insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network, media_kind, media_path, media_duration_s)
    values (a, 'test_media_3', 'Test question', '', 'public', 'lived_experience', 'video', a::text || '/long.mp4', 300);
    results := results || E'\nFAIL 7: a 5-minute video was accepted';
  exception when check_violation then
    results := results || E'\nPASS 7: videos over 2 minutes are refused';
  end;

  begin
    insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network)
    values (a, 'test_media_4', 'Test question', '  ', 'public', 'lived_experience');
    results := results || E'\nFAIL 8: an empty answer with no media was accepted';
  exception when check_violation then
    results := results || E'\nPASS 8: an answer needs words or media';
  end;

  raise exception E'Prompt media test results (all changes undone):%', results;
end $$;
