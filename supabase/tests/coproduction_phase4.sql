-- supabase/tests/coproduction_phase4.sql
--
-- Checks migration 041 (meetings, attendance, action items, video minutes).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs three lived-experience members who are not moderators, and one moderator.

do $$
declare
  f uuid;   -- facilitator
  o uuid;   -- observer
  x uuid;   -- not a member
  md uuid;  -- a moderator
  sp uuid;
  mt uuid;
  att uuid;
  n int;
  st text;
  mins bigint;
  results text := '';
begin
  -- ── Setup ───────────────────────────────────────────────────
  select p.id into f from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into o from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id <> f
   order by p.created_at limit 1;
  select p.id into x from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id not in (f, o)
   order by p.created_at limit 1;
  select id into md from public.profiles where is_moderator order by created_at limit 1;
  if f is null or o is null or x is null or md is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators, and one moderator';
  end if;

  insert into public.copro_spaces (title, created_by) values ('__test space', f) returning id into sp;
  insert into public.copro_members (space_id, user_id, role) values (sp, f, 'facilitator'), (sp, o, 'observer');

  -- ── Scheduling ──────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  insert into public.copro_meetings (space_id, title, scheduled_for, created_by)
  values (sp, '__test meeting', now() + interval '1 hour', f) returning id into mt;
  results := results || E'\nPASS 1: facilitators can schedule a meeting';

  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where user_id = o and kind = 'copro_meeting_scheduled' and ref_id = sp;
  results := results || case when n = 1
    then E'\nPASS 2: members are told a meeting was scheduled'
    else E'\nFAIL 2: no notification for the scheduled meeting' end;
  perform set_config('role', 'authenticated', true);

  begin
    insert into public.copro_meetings (space_id, title, scheduled_for, created_by, allow_recording)
    values (sp, '__test recorded', now(), f, true);
    results := results || E'\nFAIL 3: a meeting was created with recording switched on';
  exception when others then
    results := results || E'\nPASS 3: recording can''t be switched on';
  end;

  begin
    update public.copro_meetings set status = 'live' where id = mt;
    results := results || E'\nFAIL 4: meeting status was changed directly';
  exception when insufficient_privilege then
    results := results || E'\nPASS 4: meeting status only changes through start/end';
  end;

  perform public.set_copro_meeting_status(mt, 'live');
  select status into st from public.copro_meetings where id = mt;
  results := results || case when st = 'live'
    then E'\nPASS 5: a facilitator can start the meeting'
    else E'\nFAIL 5: the meeting did not start' end;

  -- ── Observers and attendance ────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_meetings where id = mt;
  results := results || case when n = 1
    then E'\nPASS 6: observers can see meetings (and attend)'
    else E'\nFAIL 6: an observer can''t see the meeting' end;
  begin
    insert into public.copro_meetings (space_id, title, scheduled_for, created_by) values (sp, '__test by observer', now(), o);
    results := results || E'\nFAIL 7: an observer scheduled a meeting';
  exception when others then
    results := results || E'\nPASS 7: observers can''t schedule meetings';
  end;
  begin
    perform public.set_copro_meeting_status(mt, 'ended');
    results := results || E'\nFAIL 8: an observer ended the meeting';
  exception when insufficient_privilege then
    results := results || E'\nPASS 8: observers can''t end the meeting';
  end;

  att := public.record_copro_meeting_join(mt);
  perform set_config('role', 'postgres', true);
  update public.copro_meeting_attendance set joined_at = now() - interval '30 minutes' where id = att;
  perform set_config('role', 'authenticated', true);
  perform public.record_copro_meeting_leave(att);
  select count(*) into n from public.copro_meeting_attendance where id = att and left_at is not null;
  results := results || case when n = 1
    then E'\nPASS 9: joining and leaving are recorded'
    else E'\nFAIL 9: attendance was not recorded' end;

  -- ── Non-members ─────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_meetings where id = mt;
  results := results || case when n = 0
    then E'\nPASS 10: non-members can''t see a space''s meetings'
    else E'\nFAIL 10: a non-member can see a meeting' end;
  begin
    perform public.record_copro_meeting_join(mt);
    results := results || E'\nFAIL 11: a non-member was recorded as joining';
  exception when insufficient_privilege then
    results := results || E'\nPASS 11: non-members can''t join meetings';
  end;

  -- ── Video minutes (moderators only) ─────────────────────────
  select coalesce(sum(participant_minutes), 0) into mins from public.copro_video_minutes();
  results := results || case when mins = 0
    then E'\nPASS 12: only moderators can see video minutes'
    else E'\nFAIL 12: a non-moderator can see video minutes' end;
  perform set_config('request.jwt.claims', json_build_object('sub', md, 'role', 'authenticated')::text, true);
  select coalesce(sum(participant_minutes), 0) into mins from public.copro_video_minutes() where network = 'lived_experience';
  results := results || case when mins >= 29
    then E'\nPASS 13: moderators see this month''s video minutes (' || mins || ' min)'
    else E'\nFAIL 13: video minutes were not counted (' || mins || ')' end;

  -- ── Action items ────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  insert into public.copro_action_items (space_id, meeting_id, title, owner_id, created_by)
  values (sp, mt, '__test action', o, f);
  results := results || E'\nPASS 14: facilitators can add action items for a member';
  begin
    insert into public.copro_action_items (space_id, title, owner_id, created_by) values (sp, '__test bad owner', x, f);
    results := results || E'\nFAIL 15: an action item was given to a non-member';
  exception when insufficient_privilege then
    results := results || E'\nPASS 15: action items can only be given to members';
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  update public.copro_action_items set done = true where space_id = sp and owner_id = o;
  get diagnostics n = row_count;
  results := results || case when n = 1
    then E'\nPASS 16: the person responsible can tick off their action'
    else E'\nFAIL 16: the owner could not tick off their action' end;

  -- ── Ending ──────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.set_copro_meeting_status(mt, 'ended');
  select status into st from public.copro_meetings where id = mt;
  results := results || case when st = 'ended'
    then E'\nPASS 17: a facilitator can end the meeting'
    else E'\nFAIL 17: the meeting did not end' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
