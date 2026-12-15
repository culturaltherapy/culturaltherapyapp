-- 059: Report a whole direct-message conversation to moderators.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/report_conversations.sql
--
-- Decided by the team (2026-12-15):
--   - When a member reports a conversation, the whole conversation up to
--     that moment is copied into the report. Moderators read that copy
--     only; it can't be changed afterwards, and later messages stay private
--     unless the conversation is reported again.
--   - The other person isn't told (reports are confidential, as for posts).
--   - Direct messages only.
--
-- Before this, a conversation could be reported, but moderators couldn't
-- read it: only the two people in it can read its messages.
--
-- Only someone in the conversation can report it. The copy goes with the
-- report, so it follows the report's retention (migration 052: kept until
-- 2 years after the reported person's account is deleted).

-- 1) The copy
create table if not exists public.mod_report_messages (
  report_id    uuid not null references public.mod_reports(id) on delete cascade,
  seq          integer not null,
  message_id   uuid,
  sender_id    uuid,
  sender_alias text,
  body         text not null,
  sent_at      timestamptz not null,
  primary key (report_id, seq)
);
alter table public.mod_report_messages enable row level security;
revoke insert, update, delete on public.mod_report_messages from anon, authenticated;
drop policy if exists "mod_report_messages_moderators" on public.mod_report_messages;
create policy "mod_report_messages_moderators" on public.mod_report_messages
  for select to authenticated using (public.is_moderator(auth.uid()));

-- 2) Only people in the conversation can report it; the report is about the
-- other person. (Runs before mod_reports_fill_people from 052.)
create or replace function public.mod_reports_dm_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  other uuid;
begin
  if new.target_table is distinct from 'dm_threads' then return new; end if;
  select case when user_a = new.reporter_id then user_b else user_a end into other
    from public.dm_threads
   where id = new.target_id and (user_a = new.reporter_id or user_b = new.reporter_id);
  if other is null then
    raise exception 'You can only report conversations you are in.' using errcode = '42501';
  end if;
  new.subject_user_id := other;
  return new;
end;
$$;
drop trigger if exists mod_reports_dm_check on public.mod_reports;
create trigger mod_reports_dm_check
  before insert on public.mod_reports
  for each row execute function public.mod_reports_dm_check();

-- 3) Copy the conversation into the report
create or replace function public.mod_reports_copy_dm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.target_table is distinct from 'dm_threads' then return new; end if;
  insert into public.mod_report_messages (report_id, seq, message_id, sender_id, sender_alias, body, sent_at)
  select new.id,
         row_number() over (order by m.created_at, m.id),
         m.id, m.sender_id, p.alias, m.body, m.created_at
    from public.dm_messages m
    left join public.profiles p on p.id = m.sender_id
   where m.thread_id = new.target_id;
  return new;
end;
$$;
drop trigger if exists mod_reports_copy_dm on public.mod_reports;
create trigger mod_reports_copy_dm
  after insert on public.mod_reports
  for each row execute function public.mod_reports_copy_dm();
