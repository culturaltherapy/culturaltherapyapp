-- supabase/tests/coproduction_phase1.sql
--
-- Checks migration 038 (co-production spaces, phase 1).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs three lived-experience members who are not moderators and have no
-- blocks between them. One of them is temporarily made a carers-only member.

do $$
declare
  f uuid;   -- facilitator (temporarily a peer supporter)
  c uuid;   -- joins as a contributor
  x uuid;   -- outsider (temporarily carers-only)
  o uuid;   -- (reused) observer = x before leaving lived experience
  sp uuid;  -- the space
  th uuid;  -- a thread
  doc uuid; -- a document
  req uuid;
  n int;
  results text := '';
begin
  -- ── Setup (as the SQL Editor's admin role) ──────────────────
  select p.id into f from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id <> f
   order by p.created_at limit 1;
  select p.id into x from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id not in (f, c)
   order by p.created_at limit 1;
  if f is null or c is null or x is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators';
  end if;
  delete from public.user_blocks where blocker_id in (f, c, x) and blocked_id in (f, c, x);

  update public.app_config set value = 'true' where key = 'coproduction_enabled';
  update public.profiles set is_peer_supporter = false where id in (c, x);
  update public.profiles set is_peer_supporter = true  where id = f;

  -- ── Who can start a space ───────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.create_copro_space('__test space by member');
    results := results || E'\nFAIL 1: a member who is not a peer supporter started a space';
  exception when insufficient_privilege then
    results := results || E'\nPASS 1: only peer supporters and moderators can start a space';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  sp := public.create_copro_space('__test co-production space', 'testing', 'lived_experience', 'listed', 'request');
  results := results || case when public.copro_role(sp, f) = 'facilitator'
    then E'\nPASS 2: a peer supporter can start a space and becomes its facilitator'
    else E'\nFAIL 2: the creator is not the facilitator' end;

  -- ── Joining ─────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_spaces where id = sp;
  results := results || case when n = 1
    then E'\nPASS 3: network members can see a listed space'
    else E'\nFAIL 3: a listed space is not visible to network members' end;

  req := public.request_copro_space(sp, 'I would like to help');
  select count(*) into n from public.copro_threads where space_id = sp;  -- not a member yet
  begin
    insert into public.copro_threads (space_id, author_id, title) values (sp, c, '__test before joining');
    results := results || E'\nFAIL 4: a non-member posted in a space';
  exception when others then
    results := results || E'\nPASS 4: non-members can''t post in a space';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.respond_copro_request(req, true);
  results := results || case when public.copro_role(sp, c) = 'contributor'
    then E'\nPASS 5: a facilitator can accept a join request'
    else E'\nFAIL 5: accepting a request did not add the member' end;

  select count(*) into n from public.notifications
   where user_id = f and kind = 'copro_request_received' and ref_id = sp;
  results := results || case when n >= 1
    then E'\nPASS 6: facilitators are notified of join requests'
    else E'\nFAIL 6: no notification for the join request' end;

  -- ── Discussions ─────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.copro_threads (space_id, author_id, title, body)
  values (sp, c, '__test thread', 'hello') returning id into th;
  insert into public.copro_replies (thread_id, author_id, body) values (th, c, '__test reply');
  select count(*) into n from public.copro_replies where thread_id = th;
  results := results || case when n = 1
    then E'\nPASS 7: contributors can start threads and reply'
    else E'\nFAIL 7: a contributor could not post' end;

  begin
    insert into public.copro_threads (space_id, author_id, title) values (sp, f, '__test as someone else');
    results := results || E'\nFAIL 8: a member posted under someone else''s name';
  exception when others then
    results := results || E'\nPASS 8: members can''t post under someone else''s name';
  end;

  -- Observers can read but not write
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.set_copro_member_role(sp, c, 'observer');
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    insert into public.copro_threads (space_id, author_id, title) values (sp, c, '__test as observer');
    results := results || E'\nFAIL 9: an observer posted';
  exception when others then
    results := results || E'\nPASS 9: observers can read but not post';
  end;
  select count(*) into n from public.copro_threads where id = th;
  results := results || case when n = 1
    then E'\nPASS 10: observers can still read discussions'
    else E'\nFAIL 10: an observer can''t read discussions' end;

  -- ── Documents ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  insert into public.copro_documents (space_id, title, uploaded_by)
  values (sp, '__test document', f) returning id into doc;
  insert into public.copro_document_versions (document_id, version, storage_path, file_name, mime, size_bytes, uploaded_by)
  values (doc, 1, sp::text || '/' || doc::text || '/1-test.pdf', 'test.pdf', 'application/pdf', 1000, f);
  begin
    insert into public.copro_document_versions (document_id, version, storage_path, file_name, mime, size_bytes, uploaded_by)
    values (doc, 2, 'somewhere-else/test.pdf', 'test.pdf', 'application/pdf', 1000, f);
    results := results || E'\nFAIL 11: a document version was stored outside its space''s folder';
  exception when others then
    results := results || E'\nPASS 11: document files must live in their space''s private folder';
  end;

  -- ── Outsiders ───────────────────────────────────────────────
  perform set_config('role', 'postgres', true);
  update public.network_memberships set status = 'left' where user_id = x and network = 'lived_experience';
  insert into public.network_memberships (user_id, network, status, onboarding_completed_at)
  values (x, 'carers', 'active', now())
  on conflict (user_id, network) do update set status = 'active', onboarding_completed_at = now();
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);

  select count(*) into n from public.copro_spaces where id = sp;
  results := results || case when n = 0
    then E'\nPASS 12: carers-only members can''t see lived experience spaces'
    else E'\nFAIL 12: a carers-only member can see a lived experience space' end;
  select count(*) into n from public.copro_documents where id = doc;
  results := results || case when n = 0
    then E'\nPASS 13: non-members can''t see a space''s documents'
    else E'\nFAIL 13: a non-member can see a space''s documents' end;
  select count(*) into n from public.copro_threads where id = th;
  results := results || case when n = 0
    then E'\nPASS 14: non-members can''t read a space''s discussions'
    else E'\nFAIL 14: a non-member can read a space''s discussions' end;

  -- ── Hiding ──────────────────────────────────────────────────
  perform set_config('role', 'postgres', true);
  update public.copro_threads set is_hidden = true where id = th;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_threads where id = th;
  results := results || case when n = 0
    then E'\nPASS 15: hidden threads disappear for other members'
    else E'\nFAIL 15: a hidden thread is still visible to other members' end;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    update public.copro_threads set is_hidden = false where id = th;
    results := results || E'\nFAIL 16: an author un-hid their own hidden thread';
  exception when insufficient_privilege then
    results := results || E'\nPASS 16: only moderators can restore hidden content';
  end;

  -- ── Switch off ──────────────────────────────────────────────
  perform set_config('role', 'postgres', true);
  update public.app_config set value = 'false' where key = 'coproduction_enabled';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  begin
    perform public.create_copro_space('__test while switched off');
    results := results || E'\nFAIL 17: a peer supporter started a space while co-production is switched off';
  exception when insufficient_privilege then
    results := results || E'\nPASS 17: while switched off, only moderators can start spaces';
  end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
