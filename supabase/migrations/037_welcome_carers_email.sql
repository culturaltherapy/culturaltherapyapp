-- 037_welcome_carers_email.sql
-- Allow the welcome_carers email (sent when someone joins the carers
-- network). Same list as 027, plus welcome_carers.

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
    'prompt_like'
  ));
