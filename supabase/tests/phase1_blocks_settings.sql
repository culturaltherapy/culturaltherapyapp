-- supabase/tests/phase1_blocks_settings.sql
--
-- Checks migration 035 (blocking) and the Settings actions for networks.
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs two onboarded lived-experience members who are not moderators and
-- have no pending or accepted connection between them.

do $$
declare
  a uuid;   -- does the blocking
  b uuid;   -- gets blocked
  n int;
  ok boolean;
  st text;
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
     and not exists (
       select 1 from public.connections c
        where c.pair_a = least(p.id, a) and c.pair_b = greatest(p.id, a)
          and c.status in ('pending', 'accepted'))
   order by p.created_at limit 1;
  if a is null or b is null then
    raise exception 'TEST NOT RUN: needs two lived-experience members who are not moderators and not connected';
  end if;
  delete from public.user_blocks
   where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a);

  -- B has asked to connect with A
  insert into public.connections (requester_id, recipient_id, status) values (b, a, 'pending');

  -- ── A blocks B ──────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  select count(*) into n from public.profiles where id = b;
  results := results || case when n = 1
    then E'\nPASS 1: before blocking, A can see B''s profile'
    else E'\nFAIL 1: A could not see B''s profile before blocking (test setup problem)' end;

  perform public.block_user(b);

  select count(*) into n from public.profiles where id = b;
  results := results || case when n = 0
    then E'\nPASS 2: after blocking, A can no longer see B''s profile'
    else E'\nFAIL 2: A can still see B''s profile after blocking' end;

  select count(*) into n from public.my_blocks() where blocked_id = b and alias is not null;
  results := results || case when n = 1
    then E'\nPASS 3: A''s blocked list shows B with a name'
    else E'\nFAIL 3: A''s blocked list does not show B' end;

  -- ── As B ────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.profiles where id = a;
  results := results || case when n = 0
    then E'\nPASS 4: B can no longer see A''s profile either'
    else E'\nFAIL 4: B can still see A''s profile' end;

  select count(*) into n from public.user_blocks where blocked_id = b;
  results := results || case when n = 0
    then E'\nPASS 5: B can''t see that they''ve been blocked'
    else E'\nFAIL 5: B can see the block' end;

  begin
    insert into public.connections (requester_id, recipient_id, status) values (b, a, 'pending');
    results := results || E'\nFAIL 6: B sent a new connection request to A after being blocked';
  exception when others then
    results := results || E'\nPASS 6: B can''t send A a new connection request';
  end;

  begin
    perform public.block_user(b);
    results := results || E'\nFAIL 7: a member blocked themselves';
  exception when others then
    results := results || E'\nPASS 7: members can''t block themselves';
  end;

  -- ── Check, as admin ─────────────────────────────────────────
  perform set_config('role', 'postgres', true);

  select status into st from public.connections
   where requester_id = b and recipient_id = a order by created_at desc limit 1;
  results := results || case when st = 'cancelled'
    then E'\nPASS 8: B''s pending request was withdrawn when A blocked them'
    else E'\nFAIL 8: B''s pending request is still ' || coalesce(st, 'missing') end;

  -- Even an accepted connection doesn't let them message
  update public.connections set status = 'accepted'
   where requester_id = b and recipient_id = a and status = 'cancelled';
  ok := public.are_connected(a, b);
  results := results || case when not ok
    then E'\nPASS 9: blocked members count as not connected, so they can''t message'
    else E'\nFAIL 9: blocked members can still message each other' end;

  -- ── A unblocks B ────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.unblock_user(b);

  select count(*) into n from public.profiles where id = b;
  ok := public.are_connected(a, b);
  results := results || case when n = 1 and ok
    then E'\nPASS 10: after unblocking, they can see each other and their connection is back'
    else E'\nFAIL 10: unblocking didn''t restore the profile or connection' end;

  -- ── Network settings ────────────────────────────────────────
  update public.network_memberships set bridge_opt_in = true
   where user_id = a and network = 'lived_experience';
  get diagnostics n = row_count;
  results := results || case when n = 1
    then E'\nPASS 11: members can change their own sharing choices'
    else E'\nFAIL 11: a member could not change their own sharing choices' end;

  begin
    update public.network_memberships set status = 'left'
     where user_id = a and network = 'lived_experience';
    results := results || E'\nFAIL 12: a member changed their membership status directly';
  exception when insufficient_privilege then
    results := results || E'\nPASS 12: membership status can only change through join/leave';
  end;

  update public.network_memberships set bridge_opt_in = true where user_id = b;
  get diagnostics n = row_count;
  results := results || case when n = 0
    then E'\nPASS 13: members can''t change someone else''s sharing choices'
    else E'\nFAIL 13: a member changed someone else''s sharing choices' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
