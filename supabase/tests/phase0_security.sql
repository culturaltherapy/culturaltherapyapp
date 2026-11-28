-- supabase/tests/phase0_security.sql
--
-- Checks migrations 028 (privilege guard), 029 (presence split) and
-- 030 (prompt visibility).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box. That is deliberate: raising an
-- error at the end is what undoes every test change, so no real data is
-- altered. The box lists 13 lines; every one should start with PASS.
--
-- Needs at least two onboarded members who are not moderators or peer
-- supporters and don't share a Tribe.

do $$
declare
  a uuid;
  b uuid;
  n int;
  n2 int;
  n3 int;
  results text := '';
begin
  -- Pick test members (still running as the SQL Editor's admin role)
  select p.id into a from public.profiles p
   where not p.is_moderator and not p.is_peer_supporter and p.onboarding_completed_at is not null
   order by p.created_at limit 1;

  select p.id into b from public.profiles p
   where not p.is_moderator and p.onboarding_completed_at is not null
     and p.id <> a and not public.shares_tribe(p.id, a)
   order by p.created_at limit 1;

  if a is null or b is null then
    raise exception 'TEST NOT RUN: needs two onboarded members who are not moderators/peer supporters and do not share a Tribe';
  end if;

  -- ── Act as member A ───────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  begin
    update public.profiles set is_moderator = true where id = a;
    results := results || E'\nFAIL 1: a member made themselves a moderator';
  exception when insufficient_privilege then
    results := results || E'\nPASS 1: members cannot make themselves moderators';
  end;

  begin
    update public.profiles set is_peer_supporter = true where id = a;
    results := results || E'\nFAIL 2: a member made themselves a peer supporter';
  exception when insufficient_privilege then
    results := results || E'\nPASS 2: members cannot make themselves peer supporters';
  end;

  begin
    update public.profiles set id_verified = not id_verified where id = a;
    results := results || E'\nFAIL 3: a member changed their own ID verification';
  exception when insufficient_privilege then
    results := results || E'\nPASS 3: members cannot change their own ID verification';
  end;

  begin
    update public.profiles set accepts_calls = false where id = a;
    update public.profiles set accepts_calls = true where id = a;
    results := results || E'\nFAIL 4: a non-supporter switched on calls';
  exception when insufficient_privilege then
    results := results || E'\nPASS 4: only peer supporters and moderators can accept calls';
  end;

  begin
    update public.profiles set bio = coalesce(bio, '') where id = a;
    results := results || E'\nPASS 5: ordinary profile edits still work';
  exception when others then
    results := results || E'\nFAIL 5: an ordinary profile edit was rejected: ' || sqlerrm;
  end;

  -- An older app version writing tags/diagnosis to profiles gets redirected
  update public.profiles
     set experience_tags = array['__test_tag'], diagnosis = '__test_dx', diagnosis_visibility = 'private'
   where id = a;

  select count(*) into n from public.profiles
   where id = a and (cardinality(experience_tags) > 0 or diagnosis is not null);
  results := results || case when n = 0
    then E'\nPASS 6: profiles no longer stores tags or diagnosis'
    else E'\nFAIL 6: tags or diagnosis still stored on profiles' end;

  select count(*) into n from public.presence_lived_experience
   where user_id = a and '__test_tag' = any(experience_tags);
  results := results || case when n = 1
    then E'\nPASS 7: tags are saved to the new presence table'
    else E'\nFAIL 7: tags were not moved to the presence table' end;

  insert into public.profile_prompts (user_id, prompt_id, question, answer, visibility) values
    (a, '__t_public',  '__test light',  'test answer', 'public'),
    (a, '__t_tribe',   '__test medium', 'test answer', 'tribe'),
    (a, '__t_private', '__test heavy',  'test answer', 'private');

  -- ── Act as member B ───────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.lived_experience_diagnosis where user_id = a;
  results := results || case when n = 0
    then E'\nPASS 8: a private diagnosis is hidden from other members'
    else E'\nFAIL 8: a private diagnosis is visible to another member' end;

  select count(*) into n from public.presence_lived_experience where user_id = a;
  results := results || case when n = 1
    then E'\nPASS 9: experience tags are still visible to members'
    else E'\nFAIL 9: experience tags are not visible to members' end;

  select count(*) filter (where prompt_id = '__t_public'),
         count(*) filter (where prompt_id = '__t_tribe'),
         count(*) filter (where prompt_id = '__t_private')
    into n, n2, n3
    from public.profile_prompts where user_id = a;
  results := results
    || case when n = 1  then E'\nPASS 10: public prompts are visible to members'
                        else E'\nFAIL 10: a public prompt is not visible' end
    || case when n2 = 0 then E'\nPASS 11: Tribe-only prompts are hidden from non-Tribe-mates'
                        else E'\nFAIL 11: a Tribe-only prompt is visible to a non-Tribe-mate' end
    || case when n3 = 0 then E'\nPASS 12: private prompts are hidden from other members'
                        else E'\nFAIL 12: a private prompt is visible to another member' end;

  -- ── A switches the diagnosis to Tribe-only; B is still not a Tribe-mate ──
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.lived_experience_diagnosis set diagnosis_visibility = 'tribe' where user_id = a;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lived_experience_diagnosis where user_id = a;
  results := results || case when n = 0
    then E'\nPASS 13: a Tribe-only diagnosis is hidden from non-Tribe-mates'
    else E'\nFAIL 13: a Tribe-only diagnosis is visible to a non-Tribe-mate' end;

  -- Undo everything by ending with an error that carries the results
  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
