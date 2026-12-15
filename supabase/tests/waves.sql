-- supabase/tests/waves.sql
--
-- Checks migration 060 (waves).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- wave or notification is really sent. Every line should say PASS.

do $$
declare
  a uuid;   -- waves first
  b uuid;   -- waves back
  res text;
  n int;
  results text := '';
begin
  select x.id, y.id into a, b
    from public.profiles x, public.profiles y
   where x.id <> y.id
     and x.deactivated_at is null and y.deactivated_at is null
     and public.shares_network_or_discoverable(x.id, y.id)
     and not exists (select 1 from public.connections c
                      where c.status in ('pending', 'accepted')
                        and c.pair_a = least(x.id, y.id) and c.pair_b = greatest(x.id, y.id))
   limit 1;
  if a is null then raise exception 'TEST NOT RUN: needs two members who share a network and are not connected'; end if;

  delete from public.waves where (sender_id = a and recipient_id = b) or (sender_id = b and recipient_id = a);
  update public.profiles set accepts_waves = true where id in (a, b);

  -- 1) a waves at b
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  res := public.send_wave(b);
  select count(*) into n from public.notifications where user_id = b and kind = 'wave_received' and source_user_id = a and created_at > now() - interval '1 minute';
  results := results || case when res = 'sent' and n = 1
    then E'\nPASS 1: a wave is sent and the other person is told'
    else E'\nFAIL 1: got ' || res || ' with ' || n || ' notification(s)' end;

  -- 2) Waving again straight away
  res := public.send_wave(b);
  results := results || case when res = 'already_waved'
    then E'\nPASS 2: you can''t wave at the same person again within 30 days'
    else E'\nFAIL 2: a second wave gave ' || res end;

  -- 3) b waves back
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  res := public.send_wave(a);
  select count(*) into n from public.notifications where user_id = a and kind = 'wave_back' and source_user_id = b and created_at > now() - interval '1 minute';
  results := results || case when res = 'mutual' and n = 1
    then E'\nPASS 3: waving back means you''ve waved at each other, and the first person is told'
    else E'\nFAIL 3: waving back gave ' || res || ' with ' || n || ' notification(s)' end;

  -- 4) After 30 days with no answer, you can wave again (but not once they've answered)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.waves set created_at = now() - interval '31 days' where sender_id = a and recipient_id = b;
  res := public.send_wave(b);
  results := results || case when res = 'already_waved'
    then E'\nPASS 4: once they''ve waved back, there''s no need to wave again'
    else E'\nFAIL 4: got ' || res end;
  update public.waves set waved_back_at = null where sender_id = a and recipient_id = b;
  delete from public.waves where sender_id = b and recipient_id = a;
  res := public.send_wave(b);
  results := results || case when res = 'sent'
    then E'\nPASS 5: with no answer after 30 days, you can wave again'
    else E'\nFAIL 5: a wave after 30 days gave ' || res end;

  -- 5) Turned off
  update public.profiles set accepts_waves = false where id = b;
  delete from public.waves where sender_id = a and recipient_id = b;
  res := public.send_wave(b);
  results := results || case when res = 'not_allowed'
    then E'\nPASS 6: members who''ve turned waves off can''t be waved at'
    else E'\nFAIL 6: got ' || res end;
  update public.profiles set accepts_waves = true where id = b;

  -- 6) Blocked
  insert into public.user_blocks (blocker_id, blocked_id) values (b, a) on conflict do nothing;
  res := public.send_wave(b);
  results := results || case when res = 'not_allowed'
    then E'\nPASS 7: blocked members can''t wave'
    else E'\nFAIL 7: got ' || res end;
  delete from public.user_blocks where blocker_id = b and blocked_id = a;

  -- 7) Daily limit
  insert into public.waves (sender_id, recipient_id)
  select a, p.id from public.profiles p where p.id not in (a, b) limit 20
  on conflict do nothing;
  select count(*) into n from public.waves where sender_id = a and created_at > now() - interval '1 day';
  if n >= 20 then
    res := public.send_wave(b);
    results := results || case when res = 'daily_limit'
      then E'\nPASS 8: no more than 20 waves a day'
      else E'\nFAIL 8: the 21st wave gave ' || res end;
  else
    results := results || E'\nSKIP 8: not enough members to test the daily limit';
  end if;

  -- 8) Members can't write waves directly
  perform set_config('role', 'authenticated', true);
  begin
    insert into public.waves (sender_id, recipient_id) values (a, b);
    results := results || E'\nFAIL 9: a wave could be written directly';
  exception when insufficient_privilege then
    results := results || E'\nPASS 9: waves can only be sent through the app';
  end;
  perform set_config('role', 'postgres', true);

  raise exception E'Waves test results (all changes undone):%', results;
end $$;
