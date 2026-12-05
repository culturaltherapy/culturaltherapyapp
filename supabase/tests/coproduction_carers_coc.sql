-- supabase/tests/coproduction_carers_coc.sql
--
-- Checks migration 044 (carers co-production code of conduct).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs one carers-network member who is not a moderator (e.g. TestCarer1).

do $$
declare
  c   uuid;   -- a carer
  sp  uuid;   -- a carers space made just for this test
  n   int;
  msg text;
  results text := '';
begin
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'carers' and m.status = 'active'
   order by p.created_at limit 1;
  if c is null then
    raise exception 'TEST NOT RUN: needs a carers-network member who is not a moderator';
  end if;

  -- ── Versions ────────────────────────────────────────────────
  results := results || case when public.copro_coc_version('carers') = 'carers-2026-12-05'
    then E'\nPASS 1: the carers code of conduct is in force (carers-2026-12-05)'
    else E'\nFAIL 1: carers version is ' || coalesce(public.copro_coc_version('carers'), 'null') end;
  results := results || case when public.copro_coc_version('lived_experience') = 'le-2026-12-04'
    then E'\nPASS 2: the lived experience version is unchanged'
    else E'\nFAIL 2: the lived experience version changed' end;

  -- A carers space, made directly (no members, so no code of conduct needed)
  delete from public.copro_coc_acceptances where user_id = c;
  update public.app_config set value = 'true' where key = 'coproduction_carers_enabled';
  insert into public.copro_spaces (title, purpose, networks, visibility, join_mode, created_by)
  values ('__test carers coc space', 'testing', '{carers}', 'listed', 'request', c)
  returning id into sp;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);

  -- ── Asking to join without agreeing ─────────────────────────
  begin
    perform public.request_copro_space(sp, 'hello');
    results := results || E'\nFAIL 3: a carer asked to join without agreeing';
  exception when insufficient_privilege then
    get stacked diagnostics msg = message_text;
    results := results || case when msg ilike '%code of conduct%'
      then E'\nPASS 3: carers must agree before asking to join a carers space'
      else E'\nFAIL 3: refused for another reason: ' || msg end;
  end;

  -- The lived experience code doesn't count
  perform public.accept_copro_coc('lived_experience', public.copro_coc_version('lived_experience'),
                                  array['copro_coc1']);
  begin
    perform public.request_copro_space(sp, 'hello');
    results := results || E'\nFAIL 4: the lived experience code was accepted for a carers space';
  exception when insufficient_privilege then
    results := results || E'\nPASS 4: agreeing to the lived experience code doesn''t count for carers';
  end;

  begin
    perform public.accept_copro_coc('carers', 'le-2026-12-04', array['carer_copro_coc1']);
    results := results || E'\nFAIL 5: the wrong version was accepted for carers';
  exception when invalid_parameter_value then
    results := results || E'\nPASS 5: only the carers version can be agreed to for carers';
  end;

  -- ── After agreeing ──────────────────────────────────────────
  perform public.accept_copro_coc('carers', public.copro_coc_version('carers'),
                                  array['carer_copro_coc1', 'carer_copro_coc5']);
  results := results || case when public.has_accepted_copro_coc(c, 'carers')
    then E'\nPASS 6: agreeing to the carers code is recorded'
    else E'\nFAIL 6: agreeing to the carers code wasn''t recorded' end;

  perform public.request_copro_space(sp, 'hello');
  select count(*) into n from public.copro_requests where space_id = sp and user_id = c;
  results := results || case when n = 1
    then E'\nPASS 7: after agreeing, a carer can ask to join'
    else E'\nFAIL 7: could not ask to join after agreeing' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
