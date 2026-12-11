-- 053: Tell members when a moderator's call wasn't answered.
--
-- Run in the Supabase SQL Editor AFTER redeploying the send-account-emails
-- Edge Function (it has the new mod_call_missed email). Safe to run twice.
-- Test: supabase/tests/missed_call_notice.sql
--
-- Before this, only the member's own app marked a call "missed" (after
-- ringing for 30 seconds), so a member whose app was closed or minimised
-- never heard about the call. Now:
--   - a call that is never answered counts as missed whether it times out
--     or the moderator hangs up first
--   - a job every minute marks calls still ringing after 60 seconds as
--     missed, even if neither app is open
--   - a missed call gives the member an in-app notification (as before)
--     and an email, unless they've turned off message emails

-- ─────────────────────────────────────────────────────────────
-- 1) Allow the new email
-- ─────────────────────────────────────────────────────────────
alter table public.account_email_queue
  drop constraint if exists account_email_queue_template_check;

alter table public.account_email_queue
  add constraint account_email_queue_template_check
  check (template in (
    'account_deactivated',
    'account_reactivated',
    'deletion_requested',
    'deletion_completed',
    'direct_message',
    'report_crisis',
    'welcome_signup',
    'welcome_onboarding',
    'welcome_carers',
    'tribe_request_received',
    'tribe_invitation',
    'tribe_accepted',
    'connection_request',
    'connection_accepted',
    'thread_reply',
    'post_comment',
    'post_like',
    'media_comment',
    'media_like',
    'prompt_comment',
    'prompt_like',
    'mod_call_missed'
  ));

-- ─────────────────────────────────────────────────────────────
-- 2) A call that rang and was never answered → notification + email
-- ─────────────────────────────────────────────────────────────
create or replace function public.on_mod_call_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'ringing'
     and new.status in ('missed', 'ended')
     and new.accepted_at is null then
    insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
    values (
      new.recipient_id,
      'mod_call_missed',
      new.initiator_id,
      'mod_call',
      new.id,
      jsonb_build_object('kind', new.kind, 'report_id', new.report_id)
    );

    perform public.queue_notification_email(
      new.recipient_id,
      coalesce((select email_on_dm from public.profiles where id = new.recipient_id), true),
      'mod_call_missed',
      new.id,   -- one email per call
      1440,
      jsonb_build_object('kind', new.kind)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists tg_mod_call_status_change on public.mod_calls;
create trigger tg_mod_call_status_change
  after update on public.mod_calls
  for each row execute function public.on_mod_call_status_change();

-- ─────────────────────────────────────────────────────────────
-- 3) Calls left ringing (both apps closed) are marked missed
-- ─────────────────────────────────────────────────────────────
create or replace function public.expire_ringing_mod_calls()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  update public.mod_calls
     set status = 'missed', ended_at = coalesce(ended_at, now())
   where status = 'ringing'
     and created_at < now() - interval '60 seconds';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.expire_ringing_mod_calls() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'expire-ringing-mod-calls';
select cron.schedule(
  'expire-ringing-mod-calls',
  '* * * * *',
  $$select public.expire_ringing_mod_calls()$$
);
