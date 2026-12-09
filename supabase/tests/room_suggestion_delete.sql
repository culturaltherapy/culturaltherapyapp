-- supabase/tests/room_suggestion_delete.sql
--
-- Checks migration 049 (withdrawing and deleting room suggestions).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs two onboarded lived-experience members who are not moderators, and
-- one moderator. Run 048 and 049 first.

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
   order by p.created_at limit 1;
  select p.id into b from public.profiles p
   where not p.is_moderator and public.in_network(p.id, 'lived_experience') and p.id <> a
   order by p.created_at limit 1;
  select p.id into m from public.profiles p where p.is_moderator order by p.created_at limit 1;
  if a is null or b is null or m is null then
    raise exception 'TEST NOT RUN: needs two lived-experience non-moderators and a moderator';
  end if;

  delete from public.discussion_room_suggestions where suggested_by = a and status = 'pending';

  -- ── As A: make three suggestions ────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  s1 := public.suggest_discussion_room('lived_experience', '__test withdraw', null, 'Suggestion A will withdraw.', false);
  s2 := public.suggest_discussion_room('lived_experience', '__test approve', null, 'Suggestion the moderator approves.', false);
  s3 := public.suggest_discussion_room('lived_experience', '__test other', null, 'Suggestion B tries to delete.', false);

  -- ── As B ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  ok := false;
  begin
    perform public.delete_room_suggestion(s3);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 1: members cannot delete someone else''s suggestion'
    else E'\nFAIL 1: a member deleted someone else''s suggestion' end;

  -- ── As A: withdraw ──────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.delete_room_suggestion(s1);
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.discussion_room_suggestions where id = s1;
  results := results || case when n = 0
    then E'\nPASS 2: a member can withdraw their own waiting suggestion'
    else E'\nFAIL 2: withdrawing did not delete the suggestion' end;
  select count(*) into n from public.notifications where ref_kind = 'room_suggestion' and ref_id = s1;
  results := results || case when n = 0
    then E'\nPASS 3: moderators'' notifications about it are removed too'
    else E'\nFAIL 3: ' || n || ' notifications about the withdrawn suggestion remain' end;

  -- ── As the moderator: approve s2 ────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  r := public.review_room_suggestion(s2, true);

  -- ── As A: cannot withdraw once reviewed ─────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  ok := false;
  begin
    perform public.delete_room_suggestion(s2);
  exception when others then ok := true; end;
  results := results || case when ok
    then E'\nPASS 4: members cannot delete a suggestion once it has been reviewed'
    else E'\nFAIL 4: a member deleted a reviewed suggestion' end;

  -- ── As the moderator: delete reviewed and waiting ones ──────
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.delete_room_suggestion(s2);
  perform public.delete_room_suggestion(s3);
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.discussion_room_suggestions where id in (s2, s3);
  results := results || case when n = 0
    then E'\nPASS 5: moderators can delete any suggestion'
    else E'\nFAIL 5: moderator delete did not work' end;
  select count(*) into n from public.discussion_rooms where id = r;
  results := results || case when n = 1
    then E'\nPASS 6: deleting an approved suggestion keeps its room'
    else E'\nFAIL 6: the room went with the suggestion' end;
  select count(*) into n from public.audit_log
   where action = 'room_suggestion_deleted' and target_id in (s2, s3) and actor_id = m;
  results := results || case when n = 2
    then E'\nPASS 7: moderator deletions are written to the audit log'
    else E'\nFAIL 7: ' || n || ' of 2 deletions in the audit log' end;

  raise exception E'Room suggestion delete test results (all changes undone):%', results;
end $$;
