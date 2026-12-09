-- supabase/tests/media_privacy_wall.sql
--
-- Checks migration 050 (privacy settings for photos/videos, and sharing
-- them to the Community Wall).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs two onboarded lived-experience members who are not moderators (the
-- first not in the carers network).

do $$
declare
  a uuid;   -- owns the test media
  b uuid;   -- looks at it
  share boolean;
  m uuid;
  n int;
  ok boolean;
  wall_at timestamptz;
  results text := '';
begin
  select p.id into a from public.profiles p
   where not p.is_moderator and public.in_network(p.id, 'lived_experience')
     and not public.in_network(p.id, 'carers')
   order by p.created_at limit 1;
  select p.id into b from public.profiles p
   where not p.is_moderator and public.in_network(p.id, 'lived_experience') and p.id <> a
   order by p.created_at limit 1;
  if a is null or b is null then
    raise exception 'TEST NOT RUN: needs two lived-experience non-moderators (the first not in carers)';
  end if;
  share := public.shares_tribe(b, a);

  select count(*) into n from public.profile_media
   where created_at < now() - interval '1 second' and (visibility <> 'public' or not on_community_wall);
  results := results || case when n = 0
    then E'\nPASS 1: existing media is Public and on the Community Wall'
    else E'\nFAIL 1: ' || n || ' existing items are not Public on the wall' end;

  -- ── As A ────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  insert into public.profile_media (owner_id, url, kind, network)
  values (a, 'https://example.invalid/__test.jpg', 'image', 'lived_experience')
  returning id into m;
  select count(*) into n from public.profile_media
   where id = m and visibility = 'public' and not on_community_wall and wall_shared_at is null;
  results := results || case when n = 1
    then E'\nPASS 2: new media is Public and not on the wall unless chosen'
    else E'\nFAIL 2: new media defaults are wrong' end;

  update public.profile_media set on_community_wall = true where id = m;
  select wall_shared_at into wall_at from public.profile_media where id = m;
  results := results || case when wall_at is not null
    then E'\nPASS 3: sharing to the wall records when'
    else E'\nFAIL 3: wall_shared_at not set' end;

  ok := false;
  begin
    insert into public.profile_media (owner_id, url, kind, network)
    values (a, 'https://example.invalid/__test2.jpg', 'image', 'carers');
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 4: media cannot be added in a network you are not in'
    else E'\nFAIL 4: media was added in another network' end;

  -- ── As B: Public ────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profile_media where id = m;
  results := results || case when n = 1
    then E'\nPASS 5: Public media is visible to others in the network'
    else E'\nFAIL 5: Public media hidden' end;

  -- ── A makes it Tribe-only ───────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.profile_media set visibility = 'tribe' where id = m;
  select count(*) into n from public.profile_media where id = m and not on_community_wall and wall_shared_at is null;
  results := results || case when n = 1
    then E'\nPASS 6: making it non-Public takes it off the wall'
    else E'\nFAIL 6: non-Public media still on the wall' end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profile_media where id = m;
  results := results || case when (n = 1) = share
    then E'\nPASS 7: My Tribes media is visible only to Tribe members (these two '
         || case when share then 'share' else 'don''t share' end || ' a Tribe)'
    else E'\nFAIL 7: My Tribes visibility is wrong' end;

  -- ── A makes it Just me ──────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.profile_media set visibility = 'private' where id = m;
  select count(*) into n from public.profile_media where id = m;
  results := results || case when n = 1
    then E'\nPASS 8: the owner still sees their Just me media'
    else E'\nFAIL 8: the owner lost their own media' end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profile_media where id = m;
  results := results || case when n = 0
    then E'\nPASS 9: Just me media is hidden from everyone else'
    else E'\nFAIL 9: Just me media is visible to another member' end;

  raise exception E'Media privacy test results (all changes undone):%', results;
end $$;
