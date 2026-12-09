-- supabase/tests/room_suggestions.sql
--
-- Checks migration 048 (members suggest discussion rooms, moderators review).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change (the
-- test suggestions and the test room). Every line should say PASS.
--
-- Needs two onboarded lived-experience members who are not moderators, and
-- one moderator.

do $$
declare
  a uuid;   -- suggests rooms
  b uuid;   -- another member
  m uuid;   -- moderator
  s1 uuid; s2 uuid; s3 uuid; s4 uuid;
  r uuid;
  n int;
  ok boolean;
  results text := '';
begin
  select p.id into a from public.profiles p
   where not p.is_moderator and public.in_network(p.id, 'lived_experience')
     and not public.in_network(p.id, 'carers')
   order by p.created_at limit 1;
  select p.id into b from public.profiles p
   where not p.is_moderator and public.in_network(p.id, 'lived_experience') and p.id <> a
   order by p.created_at limit 1;
  select p.id into m from public.profiles p where p.is_moderator order by p.created_at limit 1;
  if a is null or b is null or m is null then
    raise exception 'TEST NOT RUN: needs two lived-experience non-moderators (one not in carers) and a moderator';
  end if;

  -- Start from a clean slate for A
  delete from public.discussion_room_suggestions where suggested_by = a and status = 'pending';

  -- ── As A ────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  s1 := public.suggest_discussion_room('lived_experience', '__test room one', 'A test room', 'Because we need somewhere to talk about this.', false);
  select count(*) into n from public.discussion_room_suggestions where id = s1 and status = 'pending';
  results := results || case when n = 1
    then E'\nPASS 1: a member can suggest a room and see their suggestion'
    else E'\nFAIL 1: suggestion not created or not visible to its author' end;

  ok := false;
  begin
    perform public.suggest_discussion_room('carers', '__test carers', null, 'Trying a network I am not in.', false);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 2: members cannot suggest rooms in a network they are not in'
    else E'\nFAIL 2: a member suggested a room in another network' end;

  s2 := public.suggest_discussion_room('lived_experience', '__test room two', null, 'Second suggestion for the limit test.', true);
  s3 := public.suggest_discussion_room('lived_experience', '__test room three', null, 'Third suggestion for the limit test.', false);
  ok := false;
  begin
    s4 := public.suggest_discussion_room('lived_experience', '__test room four', null, 'Fourth should be refused.', false);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 3: a fourth waiting suggestion is refused'
    else E'\nFAIL 3: more than 3 suggestions can wait at once' end;

  ok := false;
  begin
    perform public.review_room_suggestion(s1, true);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 4: members cannot approve suggestions'
    else E'\nFAIL 4: a member approved a suggestion' end;

  -- ── As B ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.discussion_room_suggestions where suggested_by = a;
  results := results || case when n = 0
    then E'\nPASS 5: members cannot see other people''s suggestions'
    else E'\nFAIL 5: a member can see someone else''s suggestions' end;

  -- ── As the moderator ────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.discussion_room_suggestions where suggested_by = a and status = 'pending';
  results := results || case when n = 3
    then E'\nPASS 6: moderators see waiting suggestions'
    else E'\nFAIL 6: moderators see ' || n || ' of 3 waiting suggestions' end;

  r := public.review_room_suggestion(s1, true, 'Good idea, thank you.', '__test room one (tidied)');
  select count(*) into n from public.discussion_rooms
   where id = r and title = '__test room one (tidied)' and networks = '{lived_experience}'::public.network_kind[] and not is_chat;
  results := results || case when n = 1
    then E'\nPASS 7: approving creates the room in the member''s network, with the moderator''s edits'
    else E'\nFAIL 7: approved room missing or wrong' end;

  -- Notifications are private to their recipient, so look as A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications
   where user_id = a and kind = 'room_suggestion_approved' and ref_id = s1;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  results := results || case when n = 1
    then E'\nPASS 8: the member is told their room was approved'
    else E'\nFAIL 8: no approval notification' end;

  ok := false;
  begin
    perform public.review_room_suggestion(s1, false);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 9: a suggestion cannot be reviewed twice'
    else E'\nFAIL 9: a reviewed suggestion was reviewed again' end;

  r := public.review_room_suggestion(s2, false, 'There is already a room for this.');
  select count(*) into n from public.discussion_room_suggestions where id = s2 and status = 'declined' and room_id is null;
  results := results || case when n = 1 and r is null
    then E'\nPASS 10: declining creates no room'
    else E'\nFAIL 10: declining went wrong' end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications
   where user_id = a and kind = 'room_suggestion_declined' and ref_id = s2 and payload->>'note' = 'There is already a room for this.';
  results := results || case when n = 1
    then E'\nPASS 11: the member is told it was declined, with the moderator''s note'
    else E'\nFAIL 11: no decline notification with the note' end;

  raise exception E'Room suggestion test results (all changes undone):%', results;
end $$;
