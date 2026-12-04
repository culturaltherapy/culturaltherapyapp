-- supabase/tests/coproduction_coc.sql
--
-- Checks migration 042 (co-production code of conduct).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs two lived-experience members who are not moderators.

do $$
declare
  f uuid;   -- facilitator (temporarily a peer supporter)
  c uuid;   -- a member who asks to join
  sp uuid;
  req uuid;
  n int;
  results text := '';
begin
  select p.id into f from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id <> f
   order by p.created_at limit 1;
  if f is null or c is null then
    raise exception 'TEST NOT RUN: needs two lived-experience members who are not moderators';
  end if;
  delete from public.user_blocks where blocker_id in (f, c) and blocked_id in (f, c);
  delete from public.copro_coc_acceptances where user_id in (f, c);
  update public.app_config set value = 'true' where key = 'coproduction_enabled';
  update public.profiles set is_peer_supporter = true where id = f;
  update public.profiles set is_peer_supporter = false where id = c;

  perform set_config('role', 'authenticated', true);

  -- ── Starting a space ────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  begin
    perform public.create_copro_space('__test coc space');
    results := results || E'\nFAIL 1: a space was started without agreeing to the code of conduct';
  exception when insufficient_privilege then
    results := results || E'\nPASS 1: you must agree to the code of conduct before starting a space';
  end;

  begin
    perform public.accept_copro_coc('lived_experience', 'an-old-version', array['copro_coc1']);
    results := results || E'\nFAIL 2: an out-of-date version was accepted';
  exception when invalid_parameter_value then
    results := results || E'\nPASS 2: only the version in force can be agreed to';
  end;

  begin
    perform public.accept_copro_coc('lived_experience', public.copro_coc_version('lived_experience'), '{}');
    results := results || E'\nFAIL 3: agreed without reading any clauses';
  exception when invalid_parameter_value then
    results := results || E'\nPASS 3: agreeing needs the clauses to have been read';
  end;

  perform public.accept_copro_coc('lived_experience', public.copro_coc_version('lived_experience'),
                                  array['copro_coc1', 'copro_coc2']);
  perform public.accept_copro_coc('lived_experience', public.copro_coc_version('lived_experience'),
                                  array['copro_coc1', 'copro_coc2']);  -- twice is harmless
  select count(*) into n from public.copro_coc_acceptances where user_id = f;
  results := results || case when n = 1 and public.has_accepted_copro_coc(f, 'lived_experience')
    then E'\nPASS 4: agreeing is recorded once'
    else E'\nFAIL 4: expected one recorded agreement, found ' || n end;

  sp := public.create_copro_space('__test coc space', 'testing', 'lived_experience', 'listed', 'request');
  results := results || case when public.copro_role(sp, f) = 'facilitator'
    then E'\nPASS 5: after agreeing, a peer supporter can start a space'
    else E'\nFAIL 5: could not start a space after agreeing' end;

  -- ── Asking to join ──────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_coc_acceptances where user_id = f;
  results := results || case when n = 0
    then E'\nPASS 6: members can''t see other people''s agreements'
    else E'\nFAIL 6: a member can see someone else''s agreement' end;

  begin
    perform public.request_copro_space(sp, 'hello');
    results := results || E'\nFAIL 7: asked to join without agreeing';
  exception when insufficient_privilege then
    results := results || E'\nPASS 7: you must agree before asking to join';
  end;

  -- ── Invitations ─────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  req := public.invite_to_copro_space(sp, c, 'contributor');
  results := results || E'\nPASS 8: facilitators can invite someone who hasn''t agreed yet';

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.respond_copro_request(req, true);
    results := results || E'\nFAIL 9: accepted an invitation without agreeing';
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: you must agree before accepting an invitation';
  end;

  perform public.accept_copro_coc('lived_experience', public.copro_coc_version('lived_experience'),
                                  array['copro_coc1']);
  perform public.respond_copro_request(req, true);
  results := results || case when public.copro_role(sp, c) = 'contributor'
    then E'\nPASS 10: after agreeing, the invitation can be accepted'
    else E'\nFAIL 10: could not accept the invitation after agreeing' end;

  -- ── Carers have no co-production code yet ───────────────────
  results := results || case when public.copro_coc_version('carers') is null
                              and public.has_accepted_copro_coc(c, 'carers')
    then E'\nPASS 11: the carers network has no co-production code of conduct yet'
    else E'\nFAIL 11: carers are being asked for a code of conduct that doesn''t exist' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
