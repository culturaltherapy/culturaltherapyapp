-- supabase/tests/missed_call_notice.sql
--
-- Checks migration 053 (members are told about moderator calls they
-- didn't answer).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- notification or email is really sent. Every line should say PASS.

do $$
declare
  m uuid;   -- a moderator
  x uuid;   -- a member
  c uuid;
  n int;
  wants_email boolean;
  results text := '';
begin
  select id into m from public.profiles where is_moderator order by created_at limit 1;
  select id into x from public.profiles where not is_moderator and id <> m order by created_at limit 1;
  if m is null or x is null then raise exception 'TEST NOT RUN: needs a moderator and a member'; end if;
  select coalesce(email_on_dm, true) and exists (select 1 from auth.users where id = x and email is not null)
    into wants_email from public.profiles where id = x;

  -- 1) The moderator hangs up before it's answered
  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status)
  values (m, x, 'CT-test-1', 'video', 'ringing') returning id into c;
  update public.mod_calls set status = 'ended', ended_at = now() where id = c;

  select count(*) into n from public.notifications where ref_kind = 'mod_call' and ref_id = c and user_id = x and kind = 'mod_call_missed';
  results := results || case when n = 1
    then E'\nPASS 1: an unanswered call the moderator hung up gives the member a notice'
    else E'\nFAIL 1: expected 1 notice, got ' || n end;

  select count(*) into n from public.account_email_queue where user_id = x and template = 'mod_call_missed' and payload->>'debounce_ref' = c::text;
  results := results || case when n = (case when wants_email then 1 else 0 end)
    then E'\nPASS 2: the email follows the member''s message email setting'
    else E'\nFAIL 2: expected ' || (case when wants_email then 1 else 0 end) || ' email(s), got ' || n end;

  -- 2) An answered call: no notice
  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status)
  values (m, x, 'CT-test-2', 'audio', 'ringing') returning id into c;
  update public.mod_calls set status = 'accepted', accepted_at = now() where id = c;
  update public.mod_calls set status = 'ended', ended_at = now() where id = c;
  select count(*) into n from public.notifications where ref_kind = 'mod_call' and ref_id = c;
  results := results || case when n = 0
    then E'\nPASS 3: an answered call gives no notice'
    else E'\nFAIL 3: an answered call gave a notice' end;

  -- 3) Declined by the member: no notice (they saw it)
  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status)
  values (m, x, 'CT-test-3', 'video', 'ringing') returning id into c;
  update public.mod_calls set status = 'declined', ended_at = now() where id = c;
  select count(*) into n from public.notifications where ref_kind = 'mod_call' and ref_id = c;
  results := results || case when n = 0
    then E'\nPASS 4: a declined call gives no notice'
    else E'\nFAIL 4: a declined call gave a notice' end;

  -- 4) Left ringing with both apps closed
  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status, created_at)
  values (m, x, 'CT-test-4', 'video', 'ringing', now() - interval '2 minutes') returning id into c;
  perform public.expire_ringing_mod_calls();
  select count(*) into n from public.mod_calls where id = c and status = 'missed';
  results := results || case when n = 1
    then E'\nPASS 5: a call left ringing for over a minute is marked missed'
    else E'\nFAIL 5: old ringing call was not marked missed' end;
  select count(*) into n from public.notifications where ref_kind = 'mod_call' and ref_id = c;
  results := results || case when n = 1
    then E'\nPASS 6: and the member gets a notice'
    else E'\nFAIL 6: no notice for the expired call' end;

  insert into public.mod_calls (initiator_id, recipient_id, room_name, kind, status)
  values (m, x, 'CT-test-5', 'video', 'ringing') returning id into c;
  perform public.expire_ringing_mod_calls();
  select count(*) into n from public.mod_calls where id = c and status = 'ringing';
  results := results || case when n = 1
    then E'\nPASS 7: a call that has only just started keeps ringing'
    else E'\nFAIL 7: a new call was cut off' end;

  select count(*) into n from cron.job where jobname = 'expire-ringing-mod-calls';
  results := results || case when n = 1
    then E'\nPASS 8: the every-minute job is scheduled'
    else E'\nFAIL 8: the every-minute job is missing' end;

  raise exception E'Missed call notice test results (all changes undone):%', results;
end $$;
