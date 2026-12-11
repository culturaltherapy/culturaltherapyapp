-- 054: Stop duplicate emails.
--
-- Run in the Supabase SQL Editor, THEN redeploy the send-account-emails
-- Edge Function (the new version uses claim_account_emails). Safe to run
-- twice. Test: supabase/tests/email_queue_no_duplicates.sql
--
-- A new member got about 9 welcome emails (11/12/2026):
--   - onboarding was finished twice, and each finish queued a welcome for
--     each network joined
--   - every queued email also starts the sender, and two senders running
--     at once both picked up the same unsent emails and sent them
-- Now:
--   - each welcome email (signup, lived experience, carers) is queued at
--     most once per person; repeats are quietly ignored
--   - the sender claims emails before sending them, so two senders running
--     at once never get the same email. A claim that isn't finished within
--     10 minutes (e.g. the sender crashed) is released for a retry.

-- ─────────────────────────────────────────────────────────────
-- 1) One of each welcome email per person
-- ─────────────────────────────────────────────────────────────
create or replace function public.account_email_queue_skip_repeat_welcome()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.template in ('welcome_signup', 'welcome_onboarding', 'welcome_carers')
     and exists (select 1 from public.account_email_queue q
                  where q.user_id = new.user_id and q.template = new.template) then
    return null;  -- already queued or sent: skip quietly
  end if;
  return new;
end;
$$;

drop trigger if exists account_email_queue_skip_repeat_welcome on public.account_email_queue;
create trigger account_email_queue_skip_repeat_welcome
  before insert on public.account_email_queue
  for each row execute function public.account_email_queue_skip_repeat_welcome();

-- ─────────────────────────────────────────────────────────────
-- 2) The sender claims emails before sending
-- ─────────────────────────────────────────────────────────────
alter table public.account_email_queue add column if not exists claimed_at timestamptz;

create or replace function public.claim_account_emails(p_limit int default 25)
returns setof public.account_email_queue
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.account_email_queue q
     set claimed_at = now()
   where q.id in (
     select id from public.account_email_queue
      where sent_at is null
        and attempts < 5
        and (claimed_at is null or claimed_at < now() - interval '10 minutes')
      order by created_at
      limit p_limit
      for update skip locked
   )
  returning q.*;
end;
$$;

-- Only the sender (service role) may claim
revoke all on function public.claim_account_emails(int) from public, anon, authenticated;
grant execute on function public.claim_account_emails(int) to service_role;
