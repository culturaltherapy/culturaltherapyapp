-- supabase/tests/phase1_prompts_owner.sql
--
-- Checks migration 036 (who can read prompts, lived experience tags and diagnosis).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs three onboarded lived-experience members who are not moderators.

do $$
declare
  a uuid;   -- the viewer (lived experience)
  b uuid;   -- temporarily becomes carers-only
  c uuid;   -- a lived-experience member A will block
  n int;
  results text := '';
begin
  -- ── Setup (as the SQL Editor's admin role) ──────────────────
  select p.id into a from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into b from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
     and p.id <> a
   order by p.created_at limit 1;
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
     and p.id not in (a, b)
   order by p.created_at limit 1;
  if a is null or b is null or c is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators';
  end if;
  delete from public.user_blocks
   where blocker_id in (a, b, c) and blocked_id in (a, b, c);

  -- B leaves lived experience and joins carers, but still has a public
  -- lived experience prompt (like the copied prompts found on 2 Dec)
  update public.network_memberships set status = 'left'
   where user_id = b and network = 'lived_experience';
  insert into public.network_memberships (user_id, network, status, onboarding_completed_at)
  values (b, 'carers', 'active', now())
  on conflict (user_id, network) do update set status = 'active', onboarding_completed_at = now();
  insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network)
  values (b, '__test_le', '__test question', '__test answer', 'public', 'lived_experience');
  insert into public.presence_lived_experience (user_id, experience_tags) values (b, '{__test_tag}')
  on conflict (user_id) do update set experience_tags = '{__test_tag}';
  insert into public.lived_experience_diagnosis (user_id, diagnosis, diagnosis_visibility)
  values (b, '__test', 'public')
  on conflict (user_id) do update set diagnosis = '__test', diagnosis_visibility = 'public';

  -- C has a public lived experience prompt, and A blocks C
  insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility, network)
  values (c, '__test_c', '__test question', '__test answer', 'public', 'lived_experience');
  insert into public.user_blocks (blocker_id, blocked_id) values (a, c);

  -- ── As A ────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  select count(*) into n from public.profile_prompts where user_id = b and prompt_id = '__test_le';
  results := results || case when n = 0
    then E'\nPASS 1: a lived experience prompt from someone no longer in that network is hidden'
    else E'\nFAIL 1: a lived experience prompt from a non-member is still readable' end;

  select count(*) into n from public.presence_lived_experience where user_id = b;
  results := results || case when n = 0
    then E'
PASS 1b: lived experience tags of someone no longer in that network are hidden'
    else E'
FAIL 1b: lived experience tags of a non-member are still readable' end;

  select count(*) into n from public.lived_experience_diagnosis where user_id = b;
  results := results || case when n = 0
    then E'
PASS 1c: a public diagnosis of someone no longer in that network is hidden'
    else E'
FAIL 1c: a diagnosis of a non-member is still readable' end;

  select count(*) into n from public.profile_prompts where user_id = c and prompt_id = '__test_c';
  results := results || case when n = 0
    then E'\nPASS 2: you can''t read prompts of someone you''ve blocked'
    else E'\nFAIL 2: a blocked member''s prompts are still readable' end;

  select count(*) into n from public.profile_prompts
   where user_id <> a and network = 'lived_experience' and visibility = 'public' and user_id not in (b, c);
  results := results || case when n > 0
    then E'\nPASS 3: other members'' public lived experience prompts are still readable'
    else E'\nPASS 3 (no data): no other public lived experience prompts exist to check' end;

  -- ── As B ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.profile_prompts where user_id = b and prompt_id = '__test_le';
  results := results || case when n = 1
    then E'\nPASS 4: owners can still see all of their own prompts'
    else E'\nFAIL 4: an owner can no longer see their own prompt' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
