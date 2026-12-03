-- supabase/tests/coproduction_phase3.sql
--
-- Checks migration 040 (shared notes, versions, @-mention links, and who can
-- send changes on a note's live channels).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS (a "SKIP" line means that check couldn't run on this
-- project, not that it failed).
--
-- Needs three lived-experience members who are not moderators.

do $$
declare
  c uuid;   -- contributor
  o uuid;   -- observer
  x uuid;   -- not a member
  sp uuid;
  nt uuid;
  doc uuid;
  n int;
  st text;
  results text := '';
begin
  -- ── Setup ───────────────────────────────────────────────────
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into o from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id <> c
   order by p.created_at limit 1;
  select p.id into x from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id not in (c, o)
   order by p.created_at limit 1;
  if c is null or o is null or x is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators';
  end if;

  insert into public.copro_spaces (title, created_by) values ('__test space', c) returning id into sp;
  insert into public.copro_members (space_id, user_id, role) values (sp, c, 'facilitator'), (sp, o, 'observer');
  insert into public.copro_documents (space_id, title, uploaded_by) values (sp, '__test doc', c) returning id into doc;

  -- ── Creating and saving ─────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.copro_notes (space_id, title, created_by) values (sp, '__test note', c) returning id into nt;

  perform public.save_copro_note_state(nt, encode('fake-yjs-state'::bytea, 'base64'), '<p>Hello</p>', 'Hello',
    jsonb_build_array(jsonb_build_object('type', 'document', 'id', doc)));
  select count(*) into n from public.copro_notes where id = nt and content_text = 'Hello';
  results := results || case when n = 1
    then E'\nPASS 1: contributors can create and save notes'
    else E'\nFAIL 1: a note was not saved' end;

  select count(*) into n from public.copro_links
   where from_type = 'note' and from_id = nt and to_type = 'document' and to_id = doc and from_mention;
  results := results || case when n = 1
    then E'\nPASS 2: typing @ to link a document creates a link'
    else E'\nFAIL 2: the @-mention did not create a link' end;

  select count(*) into n from public.copro_note_versions where note_id = nt;
  results := results || case when n = 1
    then E'\nPASS 3: a version is kept automatically'
    else E'\nFAIL 3: no version was kept' end;

  perform public.save_copro_note_state(nt, encode('fake-yjs-state-2'::bytea, 'base64'), '<p>Hello again</p>', 'Hello again', '[]'::jsonb);
  select count(*) into n from public.copro_links where from_type = 'note' and from_id = nt and from_mention;
  results := results || case when n = 0
    then E'\nPASS 4: removing the @-link from the note removes the link'
    else E'\nFAIL 4: the link stayed after the @-mention was removed' end;
  select count(*) into n from public.copro_note_versions where note_id = nt;
  results := results || case when n = 1
    then E'\nPASS 5: versions aren''t kept more than every 10 minutes'
    else E'\nFAIL 5: a version was kept on every save' end;

  select public.get_copro_note_state(nt) into st;
  results := results || case when decode(st, 'base64') = 'fake-yjs-state-2'::bytea
    then E'\nPASS 6: the saved state loads back exactly'
    else E'\nFAIL 6: the saved state did not load back' end;

  begin
    update public.copro_notes set content_html = '<script>bad()</script>' where id = nt;
    results := results || E'\nFAIL 7: note content was changed without the editor';
  exception when insufficient_privilege then
    results := results || E'\nPASS 7: note content can only be changed through the editor';
  end;

  -- ── Observers ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_notes where id = nt;
  results := results || case when n = 1
    then E'\nPASS 8: observers can read notes'
    else E'\nFAIL 8: an observer can''t read notes' end;
  begin
    perform public.save_copro_note_state(nt, encode('x'::bytea, 'base64'), '<p>x</p>', 'x', '[]'::jsonb);
    results := results || E'\nFAIL 9: an observer saved changes to a note';
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: observers can''t edit notes';
  end;

  -- Live channels: observers can show they're present but can't send edits
  begin
    perform set_config('realtime.topic', 'copro-note:' || nt, true);
    begin
      insert into realtime.messages (topic, extension, event, payload, private)
      values ('copro-note:' || nt, 'broadcast', 'update', '{}'::jsonb, true);
      results := results || E'\nFAIL 10: an observer could send edits on the live channel';
    exception when insufficient_privilege then
      results := results || E'\nPASS 10: observers can''t send edits on the live channel';
    end;
    perform set_config('realtime.topic', 'copro-note-aware:' || nt, true);
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('copro-note-aware:' || nt, 'broadcast', 'awareness', '{}'::jsonb, true);
    results := results || E'\nPASS 11: observers can share that they''re reading';
  exception when insufficient_privilege then
    results := results || E'\nFAIL 11: an observer couldn''t share presence on the live channel';
  when others then
    results := results || E'\nSKIP 10-11: live channel rules couldn''t be tested here (' || sqlerrm || ')';
  end;

  -- ── Non-members ─────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_notes where id = nt;
  results := results || case when n = 0
    then E'\nPASS 12: non-members can''t see notes'
    else E'\nFAIL 12: a non-member can see a note' end;
  begin
    perform public.get_copro_note_state(nt);
    results := results || E'\nFAIL 13: a non-member loaded a note';
  exception when insufficient_privilege then
    results := results || E'\nPASS 13: non-members can''t load a note';
  end;
  begin
    perform set_config('realtime.topic', 'copro-note-aware:' || nt, true);
    insert into realtime.messages (topic, extension, event, payload, private)
    values ('copro-note-aware:' || nt, 'broadcast', 'awareness', '{}'::jsonb, true);
    results := results || E'\nFAIL 14: a non-member joined a note''s live channel';
  exception when insufficient_privilege then
    results := results || E'\nPASS 14: non-members can''t join a note''s live channels';
  when others then
    results := results || E'\nSKIP 14: live channel rules couldn''t be tested here (' || sqlerrm || ')';
  end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
