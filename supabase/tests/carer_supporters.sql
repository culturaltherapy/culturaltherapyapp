-- supabase/tests/carer_supporters.sql
--
-- Checks migration 047 (Carer Supporters).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs: a moderator, a carers-network member and a lived-experience-only
-- member, none of them moderators except the first.

do $$
declare
  md uuid;   -- moderator
  c  uuid;   -- carer
  le uuid;   -- lived-experience-only member
  sp uuid;
  n  int;
  ok boolean;
  results text := '';
begin
  select id into md from public.profiles where is_moderator order by created_at limit 1;
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'carers' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into le from public.profiles p
   where not p.is_moderator
     and public.in_network(p.id, 'lived_experience') and not public.in_network(p.id, 'carers')
   order by p.created_at limit 1;
  if md is null or c is null or le is null then
    raise exception 'TEST NOT RUN: needs a moderator, a carer and a lived-experience-only member';
  end if;

  update public.profiles set is_carer_supporter = false where id in (c, le);
  update public.app_config set value = 'true' where key = 'coproduction_carers_enabled';
  perform set_config('role', 'authenticated', true);

  -- ── The carer can't make themselves a Carer Supporter ───────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    update public.profiles set is_carer_supporter = true where id = c;
    results := results || E'\nFAIL 1: a member made themselves a Carer Supporter';
  exception when insufficient_privilege then
    results := results || E'\nPASS 1: members can''t make themselves Carer Supporters';
  end;

  begin
    perform public.set_carer_supporter(c, true);
    results := results || E'\nFAIL 2: a member used the moderator tool';
  exception when insufficient_privilege then
    results := results || E'\nPASS 2: only moderators can appoint Carer Supporters';
  end;

  select count(*) into n from public.mod_carer_supporters('');
  results := results || case when n = 0
    then E'\nPASS 3: members can''t list or search carers with the moderator tool'
    else E'\nFAIL 3: a member could see the moderator list' end;

  results := results || case when not public.can_start_copro_space(c, 'carers')
    then E'\nPASS 4: an ordinary carer can''t start a carers space'
    else E'\nFAIL 4: an ordinary carer can start a carers space' end;

  -- ── A moderator appoints ────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', md, 'role', 'authenticated')::text, true);
  begin
    perform public.set_carer_supporter(le, true);
    results := results || E'\nFAIL 5: someone outside the carers network was appointed';
  exception when invalid_parameter_value then
    results := results || E'\nPASS 5: only carers can be appointed';
  end;

  perform public.set_carer_supporter(c, true);
  select count(*) into n from public.audit_log
   where action = 'carer_supporter_appointed' and target_id = c and actor_id = md;
  results := results || case when (select is_carer_supporter from public.profiles where id = c) and n >= 1
    then E'\nPASS 6: a moderator appoints a Carer Supporter, and it''s in the audit log'
    else E'\nFAIL 6: appointing didn''t work or wasn''t logged' end;

  select exists (select 1 from public.mod_carer_supporters(null) where id = c) into ok;
  results := results || case when ok
    then E'\nPASS 7: the moderator list shows the new Carer Supporter'
    else E'\nFAIL 7: the new Carer Supporter isn''t listed' end;

  -- ── The Carer Supporter starts a space ──────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.accept_copro_coc('carers', public.copro_coc_version('carers'), array['carer_copro_coc1']);
  sp := public.create_copro_space('__test carer supporter space', 'testing', 'carers', 'listed', 'request');
  results := results || case when public.copro_role(sp, c) = 'facilitator'
    then E'\nPASS 8: a Carer Supporter can start a carers space and facilitates it'
    else E'\nFAIL 8: the Carer Supporter couldn''t start a space' end;

  begin
    perform public.create_copro_space('__test wrong network', 'testing', 'lived_experience', 'listed', 'request');
    results := results || E'\nFAIL 9: a Carer Supporter started a lived experience space';
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: Carer Supporters can only start carers spaces';
  end;

  -- ── Removing ────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', md, 'role', 'authenticated')::text, true);
  perform public.set_carer_supporter(c, false);
  results := results || case when not public.can_start_copro_space(c, 'carers')
                              and public.copro_role(sp, c) = 'facilitator'
    then E'\nPASS 10: after removal they can''t start new spaces; their existing space is unchanged'
    else E'\nFAIL 10: removal didn''t work as expected' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
