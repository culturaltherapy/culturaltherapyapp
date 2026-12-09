-- 052: Keep report and safeguarding records for 2 years after an account is
-- deleted, then delete them (privacy policy, "How long we keep it",
-- signed off 09/12/2026).
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/safeguarding_retention.sql
--
-- Before this, deleting an account deleted the reports that person had made
-- straight away, and kept reports about them, and the moderation record,
-- for ever. Now:
--   deleted_accounts            when each account was deleted (no personal details)
--   mod_reports.reported_by     who made the report (survives their deletion)
--   mod_reports.subject_user_id who the report is about, worked out when it's made
--   purge_expired_safeguarding_records()  nightly, 03:30 UTC:
--     - reports about a person deleted 2+ years ago are deleted
--     - reports with no single subject (e.g. a message thread) are deleted
--       2 years after the person who made them was deleted
--     - otherwise the report stays (it's about someone still here), but
--       stops pointing at a reporter deleted 2+ years ago
--     - the moderation record (audit_log) for those reports and people goes
--       with them, and moderation actions on content that no longer exists
--       are deleted 2 years after they happened

-- ─────────────────────────────────────────────────────────────
-- 1) When accounts were deleted
-- ─────────────────────────────────────────────────────────────
create table if not exists public.deleted_accounts (
  user_id    uuid primary key,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_accounts enable row level security;
-- No policies: only the database itself reads it.

create or replace function public.record_deleted_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.deleted_accounts (user_id) values (old.id)
  on conflict (user_id) do nothing;
  return old;
end;
$$;

drop trigger if exists profiles_record_deleted on public.profiles;
create trigger profiles_record_deleted
  after delete on public.profiles
  for each row execute function public.record_deleted_account();

-- ─────────────────────────────────────────────────────────────
-- 2) Reports remember who made them and who they're about
-- ─────────────────────────────────────────────────────────────
alter table public.mod_reports add column if not exists reported_by uuid;
alter table public.mod_reports add column if not exists subject_user_id uuid;

-- A report no longer disappears when the person who made it is deleted
alter table public.mod_reports alter column reporter_id drop not null;
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
      join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
     where con.conrelid = 'public.mod_reports'::regclass and con.contype = 'f'
       and att.attname = 'reporter_id'
  loop
    execute format('alter table public.mod_reports drop constraint %I', c);
  end loop;
end $$;
alter table public.mod_reports
  add constraint mod_reports_reporter_id_fkey
  foreign key (reporter_id) references public.profiles(id) on delete set null;

-- Who wrote or owns the reported row (null when there's no single person)
create or replace function public.report_subject(p_table text, p_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  col text;
  v uuid;
begin
  col := case p_table
    when 'profiles'                 then 'id'
    when 'posts'                    then 'owner_id'
    when 'post_comments'            then 'author_id'
    when 'profile_prompts'          then 'user_id'
    when 'prompt_comments'          then 'author_id'
    when 'profile_media'            then 'owner_id'
    when 'media_comments'           then 'author_id'
    when 'discussion_posts'         then 'author_id'
    when 'copro_spaces'             then 'created_by'
    when 'copro_threads'            then 'author_id'
    when 'copro_replies'            then 'author_id'
    when 'copro_documents'          then 'uploaded_by'
    when 'copro_decisions'          then 'created_by'
    when 'copro_decision_responses' then 'user_id'
    when 'copro_corroborations'     then 'created_by'
    when 'copro_links'              then 'created_by'
    when 'copro_notes'              then 'created_by'
    when 'copro_meetings'           then 'created_by'
    else null
  end;
  if col is null or p_id is null then return null; end if;
  begin
    execute format('select %I from public.%I where id = $1', col, p_table) into v using p_id;
  exception when others then
    return null;
  end;
  return v;
end;
$$;
revoke all on function public.report_subject(text, uuid) from public, anon, authenticated;

create or replace function public.mod_reports_fill_people()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.reported_by := coalesce(new.reported_by, new.reporter_id);
  if new.subject_user_id is null then
    new.subject_user_id := case
      when new.target_kind = 'profile' and new.target_table is null then new.target_id
      else public.report_subject(new.target_table, new.target_id)
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists mod_reports_fill_people on public.mod_reports;
create trigger mod_reports_fill_people
  before insert on public.mod_reports
  for each row execute function public.mod_reports_fill_people();

-- Existing reports (where the reported row still exists)
update public.mod_reports
   set reported_by = coalesce(reported_by, reporter_id),
       subject_user_id = coalesce(subject_user_id, case
         when target_kind = 'profile' and target_table is null then target_id
         else public.report_subject(target_table, target_id)
       end)
 where reported_by is null or subject_user_id is null;

-- ─────────────────────────────────────────────────────────────
-- 3) The nightly clean-up
-- ─────────────────────────────────────────────────────────────
create or replace function public.purge_expired_safeguarding_records()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - interval '2 years';
  v_reports int := 0;
  v_unlinked int := 0;
  v_audit int := 0;
  n int;
  t text;
begin
  drop table if exists _gone;
  drop table if exists _reports;
  create temp table _gone on commit drop as
    select user_id from public.deleted_accounts where deleted_at <= cutoff;

  -- Reports to delete
  create temp table _reports on commit drop as
    select r.id from public.mod_reports r
     where r.subject_user_id in (select user_id from _gone)
        or (r.subject_user_id is null and r.reported_by in (select user_id from _gone));

  delete from public.audit_log
   where target_kind = 'mod_report' and target_id in (select id from _reports);
  get diagnostics n = row_count; v_audit := v_audit + n;

  delete from public.mod_reports where id in (select id from _reports);
  get diagnostics v_reports = row_count;

  -- Reports about someone still here: stop pointing at the deleted reporter
  update public.mod_reports set reported_by = null
   where reported_by in (select user_id from _gone);
  get diagnostics v_unlinked = row_count;

  -- Moderation record about the people themselves
  delete from public.audit_log
   where (target_kind = 'profile' and target_id in (select user_id from _gone))
      or (target_kind = 'room_suggestion' and (meta->>'suggested_by')::uuid in (select user_id from _gone));
  get diagnostics n = row_count; v_audit := v_audit + n;

  -- Actions on content that no longer exists (e.g. hidden posts of deleted
  -- accounts), once they're 2 years old
  for t in
    select distinct a.target_kind from public.audit_log a
     where a.at <= cutoff
       and a.action in ('content_hidden', 'content_restored')
       and exists (select 1 from information_schema.tables it
                    where it.table_schema = 'public' and it.table_name = a.target_kind)
  loop
    execute format(
      'delete from public.audit_log a
        where a.target_kind = %L and a.at <= $1
          and a.action in (''content_hidden'', ''content_restored'')
          and not exists (select 1 from public.%I x where x.id = a.target_id)', t, t)
      using cutoff;
    get diagnostics n = row_count; v_audit := v_audit + n;
  end loop;

  -- Nothing left to keep for these accounts
  delete from public.deleted_accounts
   where user_id in (select user_id from _gone)
     and not exists (select 1 from public.mod_reports r
                      where r.subject_user_id = deleted_accounts.user_id
                         or r.reported_by = deleted_accounts.user_id);

  return jsonb_build_object('reports_deleted', v_reports, 'reports_unlinked', v_unlinked, 'audit_deleted', v_audit);
end;
$$;

revoke all on function public.purge_expired_safeguarding_records() from public, anon, authenticated;

-- Nightly at 03:30 UTC (after the meeting chat clean-up at 03:15).
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'purge-expired-safeguarding-records';
select cron.schedule(
  'purge-expired-safeguarding-records',
  '30 3 * * *',
  $$select public.purge_expired_safeguarding_records()$$
);
