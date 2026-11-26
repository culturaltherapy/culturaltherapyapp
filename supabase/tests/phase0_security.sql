-- supabase/tests/phase0_security.sql
--
-- Checks migrations 028 (privilege guard) and 029 (presence split).
-- Paste into the Supabase SQL editor and run. Everything happens inside a
-- transaction that is rolled back, so no data changes. Results appear as
-- NOTICE lines: every line should start with PASS.
--
-- Needs at least two onboarded members who are not moderators or peer
-- supporters and don't share a Tribe.

begin;

-- Pick test users (as the SQL editor's own role, before impersonating)
select set_config('test.a', (
  select p.id::text from public.profiles p
   where not p.is_moderator and not p.is_peer_supporter and p.onboarding_completed_at is not null
   order by p.created_at limit 1), true);

select set_config('test.b', (
  select p.id::text from public.profiles p
   where not p.is_moderator and p.onboarding_completed_at is not null
     and p.id::text <> current_setting('test.a')
     and not public.shares_tribe(p.id, current_setting('test.a')::uuid)
   order by p.created_at limit 1), true);

do $$ begin
  if current_setting('test.a', true) is null or current_setting('test.b', true) is null then
    raise exception 'Not enough suitable members to run the tests';
  end if;
end $$;

-- ── Act as member A ─────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.a'), 'role', 'authenticated')::text, true);

do $$ begin
  update public.profiles set is_moderator = true where id = auth.uid();
  raise notice 'FAIL 1: member made themselves a moderator';
exception when insufficient_privilege then
  raise notice 'PASS 1: self-granting is_moderator is blocked';
end $$;

do $$ begin
  update public.profiles set is_peer_supporter = true where id = auth.uid();
  raise notice 'FAIL 2: member made themselves a peer supporter';
exception when insufficient_privilege then
  raise notice 'PASS 2: self-granting is_peer_supporter is blocked';
end $$;

do $$ begin
  update public.profiles set id_verified = not id_verified where id = auth.uid();
  raise notice 'FAIL 3: member changed id_verified';
exception when insufficient_privilege then
  raise notice 'PASS 3: changing id_verified is blocked';
end $$;

do $$ begin
  update public.profiles set accepts_calls = false where id = auth.uid();
  update public.profiles set accepts_calls = true where id = auth.uid();
  raise notice 'FAIL 4: non-supporter switched on calls';
exception when insufficient_privilege then
  raise notice 'PASS 4: only supporters/moderators can accept calls';
end $$;

do $$ begin
  update public.profiles set bio = coalesce(bio, '') where id = auth.uid();
  raise notice 'PASS 5: ordinary profile edits still work';
exception when others then
  raise notice 'FAIL 5: ordinary profile edit rejected: %', sqlerrm;
end $$;

-- Old-client write is redirected into the presence tables
update public.profiles
   set experience_tags = array['__test_tag'], diagnosis = '__test_dx', diagnosis_visibility = 'private'
 where id = auth.uid();

do $$ declare n int; begin
  select count(*) into n from public.profiles
   where id = auth.uid() and (cardinality(experience_tags) > 0 or diagnosis is not null);
  if n = 0 then raise notice 'PASS 6: profiles no longer stores tags/diagnosis';
  else raise notice 'FAIL 6: tags/diagnosis still stored on profiles'; end if;

  select count(*) into n from public.presence_lived_experience
   where user_id = auth.uid() and '__test_tag' = any(experience_tags);
  if n = 1 then raise notice 'PASS 7: tags redirected to presence_lived_experience';
  else raise notice 'FAIL 7: tags not redirected'; end if;
end $$;

-- ── Act as member B ─────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.b'), 'role', 'authenticated')::text, true);

do $$ declare n int; begin
  select count(*) into n from public.lived_experience_diagnosis
   where user_id = current_setting('test.a')::uuid;
  if n = 0 then raise notice 'PASS 8: private diagnosis hidden from another member';
  else raise notice 'FAIL 8: private diagnosis visible to another member'; end if;

  select count(*) into n from public.presence_lived_experience
   where user_id = current_setting('test.a')::uuid;
  if n = 1 then raise notice 'PASS 9: experience tags still visible to members';
  else raise notice 'FAIL 9: experience tags not visible'; end if;
end $$;

-- ── Act as member A again: Tribe-only diagnosis ─────────────
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.a'), 'role', 'authenticated')::text, true);
update public.lived_experience_diagnosis set diagnosis_visibility = 'tribe' where user_id = auth.uid();

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.b'), 'role', 'authenticated')::text, true);
do $$ declare n int; begin
  select count(*) into n from public.lived_experience_diagnosis
   where user_id = current_setting('test.a')::uuid;
  if n = 0 then raise notice 'PASS 10: Tribe-only diagnosis hidden from a non-Tribe-mate';
  else raise notice 'FAIL 10: Tribe-only diagnosis visible to a non-Tribe-mate'; end if;
end $$;

rollback;
