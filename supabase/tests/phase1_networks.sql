-- supabase/tests/phase1_networks.sql
--
-- Checks migrations 031–034 (two networks kept apart).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change (including
-- temporarily turning one member into a carer). Every line should say PASS.
--
-- Needs two onboarded members who are not moderators and don't share a Tribe.

do $$
declare
  a uuid;   -- stays a lived-experience member
  b uuid;   -- temporarily becomes a carers-only member
  t uuid;
  n int;
  results text := '';
begin
  -- ── Setup (as the SQL Editor's admin role) ──────────────────
  select p.id into a from public.profiles p
   where not p.is_moderator and p.onboarding_completed_at is not null
   order by p.created_at limit 1;
  select p.id into b from public.profiles p
   where not p.is_moderator and p.onboarding_completed_at is not null
     and p.id <> a and not public.shares_tribe(p.id, a)
   order by p.created_at limit 1;
  if a is null or b is null then
    raise exception 'TEST NOT RUN: needs two onboarded non-moderator members who do not share a Tribe';
  end if;

  -- B leaves lived experience and joins carers
  update public.network_memberships set status = 'left' where user_id = b;
  insert into public.network_memberships (user_id, network, status, onboarding_completed_at)
  values (b, 'carers', 'active', now())
  on conflict (user_id, network) do update set status = 'active', onboarding_completed_at = now();
  insert into public.presence_carers (user_id, caring_status, relationship, carer_tags, age_attested_at)
  values (b, 'current', 'parent', '{burnout}', now())
  on conflict (user_id) do nothing;

  insert into public.tribes (name, owner_id, networks) values ('__test carers tribe', b, '{carers}')
  returning id into t;

  insert into public.presence_lived_experience (user_id, experience_tags) values (a, '{__test_tag}')
  on conflict (user_id) do update set experience_tags = '{__test_tag}';

  -- ── Act as A (lived experience) ─────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  select count(*) into n from public.profiles where id = b;
  results := results || case when n = 0
    then E'\nPASS 1: lived-experience members cannot see carers-only profiles'
    else E'\nFAIL 1: a lived-experience member can see a carers-only profile' end;

  select count(*) into n from public.discussion_rooms where 'carers' = any (networks);
  results := results || case when n = 0
    then E'\nPASS 2: carers discussion rooms are hidden from lived-experience members'
    else E'\nFAIL 2: carers discussion rooms are visible to lived-experience members' end;

  select count(*) into n from public.discussion_rooms where networks = '{lived_experience}';
  results := results || case when n > 0
    then E'\nPASS 3: lived-experience rooms are still visible to their members'
    else E'\nFAIL 3: lived-experience rooms are no longer visible' end;

  select count(*) into n from public.tribes where id = t;
  results := results || case when n = 0
    then E'\nPASS 4: carers Tribes are hidden from lived-experience members'
    else E'\nFAIL 4: a carers Tribe is visible to a lived-experience member' end;

  select count(*) into n from public.presence_carers where user_id = b;
  results := results || case when n = 0
    then E'\nPASS 5: carer details are hidden from lived-experience members'
    else E'\nFAIL 5: carer details are visible to a lived-experience member' end;

  begin
    insert into public.tribes (name, owner_id, networks) values ('__test sneaky tribe', a, '{carers}');
    results := results || E'\nFAIL 6: a member created a Tribe in a network they are not in';
  exception when insufficient_privilege then
    results := results || E'\nPASS 6: members cannot create Tribes in another network';
  end;

  begin
    update public.network_memberships set status = 'suspended' where user_id = a;
    results := results || E'\nFAIL 7: a member changed their own membership status';
  exception when insufficient_privilege then
    results := results || E'\nPASS 7: members cannot change their own membership status';
  end;

  begin
    perform public.leave_network('lived_experience');
    results := results || E'\nFAIL 8: a member left their only network';
  exception when others then
    results := results || E'\nPASS 8: members cannot leave their only network';
  end;

  -- ── Act as B (carers only) ──────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.discussion_rooms where 'carers' = any (networks);
  results := results || case when n > 0
    then E'\nPASS 9: carers can see carers discussion rooms'
    else E'\nFAIL 9: carers cannot see carers rooms (did 034 run?)' end;

  select count(*) into n from public.discussion_rooms where networks = '{lived_experience}';
  results := results || case when n = 0
    then E'\nPASS 10: lived-experience rooms are hidden from carers-only members'
    else E'\nFAIL 10: lived-experience rooms are visible to a carers-only member' end;

  select count(*) into n from public.profiles where id = a;
  results := results || case when n = 0
    then E'\nPASS 11: carers-only members cannot see lived-experience profiles'
    else E'\nFAIL 11: a carers-only member can see a lived-experience profile' end;

  select count(*) into n from public.presence_lived_experience where user_id = a;
  results := results || case when n = 0
    then E'\nPASS 12: lived-experience tags are hidden from carers'
    else E'\nFAIL 12: lived-experience tags are visible to a carer' end;

  begin
    insert into public.posts (owner_id, body, visibility, network)
    values (b, '__test', 'public', 'lived_experience');
    results := results || E'\nFAIL 13: a carer posted into the lived-experience network';
  exception when insufficient_privilege then
    results := results || E'\nPASS 13: members can only post in their own network';
  end;

  -- ── Under-18s cannot join the carers network ────────────────
  perform set_config('role', 'postgres', true);
  update public.app_config set value = 'true' where key = 'carers_network_enabled';
  update public.profiles set birth_year = extract(year from now())::int - 17 where id = a;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  begin
    perform public.complete_network_onboarding(
      'carers', 'test', '{coc1}',
      jsonb_build_object('caring_status', 'current', 'relationship', 'parent', 'age_attested', true),
      '{}'::jsonb);
    results := results || E'\nFAIL 14: an under-18 joined the carers network';
  exception when others then
    results := results || E'\nPASS 14: under-18s cannot join the carers network';
  end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
