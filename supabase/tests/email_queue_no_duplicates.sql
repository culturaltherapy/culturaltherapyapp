-- supabase/tests/email_queue_no_duplicates.sql
--
-- Checks migration 054 (no duplicate emails).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- email is really sent. Every line should say PASS.
--
-- It uses a made-up address at example.com, never a member's real email.

do $$
declare
  x uuid;
  n int;
  first_ids uuid[];
  second_ids uuid[];
  results text := '';
begin
  select id into x from public.profiles order by created_at limit 1;
  if x is null then raise exception 'TEST NOT RUN: needs a member'; end if;

  -- Start from a clean slate for this test (undone at the end): park
  -- everything already waiting so the claims below only see test rows.
  update public.account_email_queue set claimed_at = now() where sent_at is null;

  -- 1) Repeat welcome emails are skipped
  delete from public.account_email_queue where user_id = x and template = 'welcome_carers';
  insert into public.account_email_queue (user_id, to_email, template) values (x, 'test@example.com', 'welcome_carers');
  insert into public.account_email_queue (user_id, to_email, template) values (x, 'test@example.com', 'welcome_carers');
  insert into public.account_email_queue (user_id, to_email, template) values (x, 'test@example.com', 'welcome_carers');
  select count(*) into n from public.account_email_queue where user_id = x and template = 'welcome_carers';
  results := results || case when n = 1
    then E'\nPASS 1: a welcome email is queued only once, however often onboarding is finished'
    else E'\nFAIL 1: expected 1 welcome_carers, got ' || n end;

  -- 2) Other emails can still repeat (e.g. one per new message)
  insert into public.account_email_queue (user_id, to_email, template, payload) values (x, 'test@example.com', 'direct_message', '{"t":1}');
  insert into public.account_email_queue (user_id, to_email, template, payload) values (x, 'test@example.com', 'direct_message', '{"t":2}');
  select count(*) into n from public.account_email_queue where user_id = x and template = 'direct_message' and to_email = 'test@example.com';
  results := results || case when n = 2
    then E'\nPASS 2: other emails are not blocked'
    else E'\nFAIL 2: expected 2 message emails, got ' || n end;

  -- 3) Two senders claiming one after another never get the same email
  select array_agg(id) into first_ids from public.claim_account_emails(25);
  select array_agg(id) into second_ids from public.claim_account_emails(25);
  results := results || case when coalesce(array_length(first_ids, 1), 0) = 3 and second_ids is null
    then E'\nPASS 3: once an email is claimed, a second sender can''t take it'
    else E'\nFAIL 3: first claim got ' || coalesce(array_length(first_ids, 1), 0) || ', second got ' || coalesce(array_length(second_ids, 1), 0) end;

  -- 4) A claim left unfinished for over 10 minutes is released for a retry
  update public.account_email_queue set claimed_at = now() - interval '11 minutes' where id = first_ids[1];
  select array_agg(id) into second_ids from public.claim_account_emails(25);
  results := results || case when second_ids = array[first_ids[1]]
    then E'\nPASS 4: an abandoned claim is retried after 10 minutes'
    else E'\nFAIL 4: abandoned claim was not retried' end;

  -- 5) Members can't claim emails
  perform set_config('role', 'authenticated', true);
  begin
    perform public.claim_account_emails(1);
    results := results || E'\nFAIL 5: a signed-in member could claim emails';
  exception when insufficient_privilege then
    results := results || E'\nPASS 5: only the email sender can claim emails';
  end;
  perform set_config('role', 'postgres', true);

  raise exception E'Email duplicates test results (all changes undone):%', results;
end $$;
