-- 055: Send queued emails within a minute.
--
-- Run in the Supabase SQL Editor AFTER saving the sender key in Vault
-- (see the steps given with this migration). Safe to run twice.
-- Test: supabase/tests/email_sender_every_minute.sql
--
-- Emails queued by the database itself (new messages, connection requests,
-- replies, likes and comments, missed moderator calls, crisis reports) were
-- only sent when someone happened to sign in, finish onboarding or change
-- settings, because nothing else started the send-account-emails function.
-- Now a job checks every minute and starts the sender when something is
-- waiting. The sender claims emails (migration 054), so this can't cause
-- duplicates even if a member's app starts it at the same moment.
--
-- The key used to call the function is the project's public "anon" key,
-- kept in Vault as 'email_sender_key' so it isn't written into the code.

create extension if not exists pg_net with schema extensions;

create or replace function public.kick_email_sender()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  if not exists (
    select 1 from public.account_email_queue
     where sent_at is null
       and attempts < 5
       and (claimed_at is null or claimed_at < now() - interval '10 minutes')
  ) then
    return 'nothing to send';
  end if;

  select decrypted_secret into v_key
    from vault.decrypted_secrets
   where name = 'email_sender_key'
   limit 1;
  if v_key is null then
    return 'no key: save email_sender_key in Vault';
  end if;

  perform net.http_post(
    url     := 'https://euwkeoktvdfqkwftkxxl.supabase.co/functions/v1/send-account-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key,
      'apikey', v_key
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  return 'sender started';
end;
$$;

revoke all on function public.kick_email_sender() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'send-queued-emails';
select cron.schedule(
  'send-queued-emails',
  '* * * * *',
  $$select public.kick_email_sender()$$
);
