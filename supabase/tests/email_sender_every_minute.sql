-- supabase/tests/email_sender_every_minute.sql
--
-- Checks migration 055 (queued emails are sent within a minute).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It finishes with a red "error" box listing the results (deliberate: it
-- undoes its changes). Every line should say PASS. It doesn't send any
-- email or call the sender.

do $$
declare
  n int;
  r text;
  results text := '';
begin
  select count(*) into n from cron.job where jobname = 'send-queued-emails' and active;
  results := results || case when n = 1
    then E'\nPASS 1: the every-minute email job is scheduled'
    else E'\nFAIL 1: the every-minute email job is missing' end;

  select count(*) into n from vault.decrypted_secrets where name = 'email_sender_key' and length(decrypted_secret) > 20;
  results := results || case when n = 1
    then E'\nPASS 2: the sender key is saved in Vault'
    else E'\nFAIL 2: email_sender_key is not in Vault (see the steps)' end;

  select count(*) into n from pg_extension where extname = 'pg_net';
  results := results || case when n = 1
    then E'\nPASS 3: pg_net is turned on'
    else E'\nFAIL 3: pg_net is not turned on' end;

  -- With nothing waiting it does nothing (park anything waiting first;
  -- undone at the end)
  update public.account_email_queue set claimed_at = now() where sent_at is null;
  r := public.kick_email_sender();
  results := results || case when r = 'nothing to send'
    then E'\nPASS 4: with nothing waiting, the sender isn''t started'
    else E'\nFAIL 4: got "' || r || '"' end;

  perform set_config('role', 'authenticated', true);
  begin
    perform public.kick_email_sender();
    results := results || E'\nFAIL 5: a signed-in member could start the sender job';
  exception when insufficient_privilege then
    results := results || E'\nPASS 5: only the database job can start it';
  end;
  perform set_config('role', 'postgres', true);

  raise exception E'Email sender job test results (all changes undone):%', results;
end $$;
