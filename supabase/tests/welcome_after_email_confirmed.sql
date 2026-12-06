-- supabase/tests/welcome_after_email_confirmed.sql
--
-- Checks migration 046 (welcome email waits for email confirmation).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change (the two
-- test accounts below are never really created). Every line should say PASS.

do $$
declare
  u_email  uuid := gen_random_uuid();   -- signs up with email, confirms later
  u_google uuid := gen_random_uuid();   -- arrives already confirmed (Google)
  n int;
  results text := '';
begin
  insert into auth.users (id, email, aud, role, created_at, updated_at)
  values (u_email, '__test_confirm_' || left(u_email::text, 8) || '@example.com',
          'authenticated', 'authenticated', now(), now());

  select count(*) into n from public.account_email_queue where user_id = u_email and template = 'welcome_signup';
  results := results || case when n = 0
    then E'\nPASS 1: no welcome email before the email address is confirmed'
    else E'\nFAIL 1: a welcome email was queued before confirmation' end;

  select count(*) into n from public.profiles where id = u_email;
  results := results || case when n = 1
    then E'\nPASS 2: the profile is still created straight away'
    else E'\nFAIL 2: no profile was created' end;

  update auth.users set email_confirmed_at = now() where id = u_email;
  select count(*) into n from public.account_email_queue where user_id = u_email and template = 'welcome_signup';
  results := results || case when n = 1
    then E'\nPASS 3: the welcome email is queued when the email is confirmed'
    else E'\nFAIL 3: expected one welcome email after confirming, found ' || n end;

  update auth.users set email_confirmed_at = now() + interval '1 minute' where id = u_email;
  select count(*) into n from public.account_email_queue where user_id = u_email and template = 'welcome_signup';
  results := results || case when n = 1
    then E'\nPASS 4: it isn''t sent twice'
    else E'\nFAIL 4: the welcome email was queued again' end;

  insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at)
  values (u_google, '__test_google_' || left(u_google::text, 8) || '@example.com',
          'authenticated', 'authenticated', now(), now(), now());
  select count(*) into n from public.account_email_queue where user_id = u_google and template = 'welcome_signup';
  results := results || case when n = 1
    then E'\nPASS 5: an account that arrives confirmed (Google) gets the welcome email at once'
    else E'\nFAIL 5: expected one welcome email for a confirmed sign-up, found ' || n end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
