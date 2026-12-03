-- supabase/tests/coproduction_phase2.sql
--
-- Checks migration 039 (links, corroboration, decisions).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs three lived-experience members who are not moderators.

do $$
declare
  f uuid;    -- facilitator
  c uuid;    -- contributor
  o uuid;    -- observer
  sp uuid;   -- space
  sp2 uuid;  -- a second space
  th uuid;   -- thread in sp
  th2 uuid;  -- thread in sp2
  doc uuid;  -- document in sp
  dec uuid;  -- decision in sp
  n int;
  st text;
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
  select p.id into o from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id not in (f, c)
   order by p.created_at limit 1;
  if f is null or c is null or o is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators';
  end if;
  delete from public.user_blocks where blocker_id in (f, c, o) and blocked_id in (f, c, o);

  insert into public.copro_spaces (title, created_by) values ('__test space', f) returning id into sp;
  insert into public.copro_spaces (title, created_by) values ('__test other space', f) returning id into sp2;
  insert into public.copro_members (space_id, user_id, role) values
    (sp, f, 'facilitator'), (sp, c, 'contributor'), (sp, o, 'observer'), (sp2, f, 'facilitator');
  insert into public.copro_threads (space_id, author_id, title) values (sp, c, '__test thread') returning id into th;
  insert into public.copro_threads (space_id, author_id, title) values (sp2, f, '__test other thread') returning id into th2;
  insert into public.copro_documents (space_id, title, uploaded_by) values (sp, '__test doc', f) returning id into doc;

  -- ── Links ───────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);

  insert into public.copro_links (space_id, from_type, from_id, to_type, to_id, anchor_page, anchor_quote, created_by)
  values (sp, 'thread', th, 'document', doc, 3, 'a quoted passage', c);
  select count(*) into n from public.copro_links where to_type = 'document' and to_id = doc;
  results := results || case when n = 1
    then E'\nPASS 1: contributors can link a discussion to a page of a document'
    else E'\nFAIL 1: a contributor could not add a link' end;

  begin
    insert into public.copro_links (space_id, from_type, from_id, to_type, to_id, created_by)
    values (sp, 'thread', th, 'thread', th2, c);
    results := results || E'\nFAIL 2: an item was linked to an item in another space';
  exception when insufficient_privilege then
    results := results || E'\nPASS 2: links can only join items in the same space';
  end;

  -- ── Corroboration ───────────────────────────────────────────
  insert into public.copro_corroborations (space_id, item_type, item_id, kind, created_by)
  values (sp, 'document', doc, 'lived_this_too', c);
  insert into public.copro_corroborations (space_id, item_type, item_id, kind, source_document_id, anchor_page, created_by)
  values (sp, 'thread', th, 'has_source', doc, 12, c);
  select count(*) into n from public.copro_corroborations where space_id = sp;
  results := results || case when n = 2
    then E'\nPASS 3: contributors can corroborate, including citing a source document'
    else E'\nFAIL 3: corroborations were not saved' end;

  begin
    insert into public.copro_corroborations (space_id, item_type, item_id, kind, created_by)
    values (sp, 'document', doc, 'questions_this', c);
    results := results || E'\nFAIL 4: "questions this" was saved without a reason';
  exception when check_violation then
    results := results || E'\nPASS 4: "questions this" needs a reason';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    insert into public.copro_corroborations (space_id, item_type, item_id, kind, created_by)
    values (sp, 'document', doc, 'lived_this_too', o);
    results := results || E'\nFAIL 5: an observer added a corroboration';
  exception when others then
    results := results || E'\nPASS 5: observers can read but not corroborate';
  end;
  select count(*) into n from public.copro_corroborations where space_id = sp;
  results := results || case when n = 2
    then E'\nPASS 6: observers can see corroborations'
    else E'\nFAIL 6: an observer can''t see corroborations' end;

  -- ── Decisions ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.copro_decisions (space_id, title, proposal, created_by)
  values (sp, '__test decision', 'We agree the guide uses plain English', c) returning id into dec;

  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where user_id = f and kind = 'copro_decision_open' and ref_id = sp;
  results := results || case when n = 1
    then E'\nPASS 7: facilitators and contributors are told a decision needs a response'
    else E'\nFAIL 7: no notification for the new decision' end;
  perform set_config('role', 'authenticated', true);

  perform public.respond_copro_decision(dec, 'agree');
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  begin
    perform public.respond_copro_decision(dec, 'object');
    results := results || E'\nFAIL 8: an objection was recorded without a reason';
  exception when check_violation then
    results := results || E'\nPASS 8: objections need a reason';
  end;
  perform public.respond_copro_decision(dec, 'stand_aside', 'Happy for others to decide');

  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    perform public.respond_copro_decision(dec, 'agree');
    results := results || E'\nFAIL 9: an observer responded to a decision';
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: observers can''t respond to decisions';
  end;
  select count(*) into n from public.copro_decision_responses where decision_id = dec;
  results := results || case when n = 2
    then E'\nPASS 10: everyone in the space can see the responses'
    else E'\nFAIL 10: responses are not visible to the space' end;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.close_copro_decision(dec, 'agreed');
    results := results || E'\nFAIL 11: a contributor recorded the outcome';
  exception when insufficient_privilege then
    results := results || E'\nPASS 11: only facilitators record the outcome';
  end;
  begin
    update public.copro_decisions set status = 'agreed' where id = dec;
    get diagnostics n = row_count;
    results := results || case when n = 0
      then E'\nPASS 12: a decision can''t be closed by editing it directly'
      else E'\nFAIL 12: a decision was closed by editing it directly' end;
  exception when others then
    results := results || E'\nPASS 12: a decision can''t be closed by editing it directly';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.close_copro_decision(dec, 'agreed', 'Agreed at the March meeting');
  select status into st from public.copro_decisions where id = dec;
  results := results || case when st = 'agreed'
    then E'\nPASS 13: a facilitator can record the outcome'
    else E'\nFAIL 13: the outcome was not recorded' end;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.respond_copro_decision(dec, 'object', 'Too late');
    results := results || E'\nFAIL 14: someone responded after the decision closed';
  exception when others then
    results := results || E'\nPASS 14: closed decisions can''t be responded to';
  end;

  -- ── Non-members and clean-up ────────────────────────────────
  perform set_config('role', 'postgres', true);
  delete from public.copro_members where space_id = sp and user_id = o;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select (select count(*) from public.copro_links where space_id = sp)
       + (select count(*) from public.copro_corroborations where space_id = sp)
       + (select count(*) from public.copro_decisions where space_id = sp) into n;
  results := results || case when n = 0
    then E'\nPASS 15: non-members can''t see a space''s links, corroborations or decisions'
    else E'\nFAIL 15: a non-member can see knowledge from a space' end;

  perform set_config('role', 'postgres', true);
  delete from public.copro_documents where id = doc;
  select (select count(*) from public.copro_links where to_id = doc)
       + (select count(*) from public.copro_corroborations where item_id = doc) into n;
  results := results || case when n = 0
    then E'\nPASS 16: deleting a document removes its links and corroborations'
    else E'\nFAIL 16: links or corroborations were left pointing at a deleted document' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
