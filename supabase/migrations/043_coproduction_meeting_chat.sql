-- 043_coproduction_meeting_chat.sql
--
-- 1) Meeting chat moves from Zoom to our own database, so Zoom never receives
--    chat messages (privacy policy, signed off 2026-12-04).
-- 2) Meeting chat and meeting attendance records are deleted automatically
--    after 12 months (privacy policy retention period).

-- ─────────────────────────────────────────────────────────────
-- 1) Meeting chat
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_meeting_messages (
  id           uuid primary key default gen_random_uuid(),
  meeting_id   uuid not null references public.copro_meetings(id) on delete cascade,
  author_id    uuid not null references public.profiles(id) on delete cascade,
  body         text not null check (char_length(trim(body)) between 1 and 1000),
  as_moderator boolean not null default false,  -- set by the trigger below
  is_hidden    boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists copro_meeting_messages_meeting_idx
  on public.copro_meeting_messages (meeting_id, created_at);
create index if not exists copro_meeting_messages_created_idx
  on public.copro_meeting_messages (created_at);

alter table public.copro_meeting_messages enable row level security;

-- Everyone who can open the meeting (space members, moderators) reads its chat
drop policy if exists "copro_meeting_messages_select" on public.copro_meeting_messages;
create policy "copro_meeting_messages_select" on public.copro_meeting_messages
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (not is_hidden and exists (
      select 1 from public.copro_meetings m
       where m.id = meeting_id and not m.is_hidden
         and public.is_copro_member(m.space_id)
    ))
  );

-- Members and moderators can write while the meeting hasn't finished
drop policy if exists "copro_meeting_messages_insert" on public.copro_meeting_messages;
create policy "copro_meeting_messages_insert" on public.copro_meeting_messages
  for insert to authenticated
  with check (
    author_id = auth.uid() and not is_hidden
    and exists (
      select 1 from public.copro_meetings m
       where m.id = meeting_id and not m.is_hidden
         and m.status in ('scheduled', 'live')
         and (public.is_copro_member(m.space_id) or public.is_moderator(auth.uid()))
    )
  );
-- No updates or deletes by members: hiding goes through mod_hide_content.

-- A moderator who isn't in the space is shown as "Moderator", as in the video
create or replace function public.copro_meeting_messages_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.as_moderator := not exists (
    select 1 from public.copro_meetings m
     where m.id = new.meeting_id and public.is_copro_member(m.space_id, new.author_id)
  );
  new.body := trim(new.body);
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists copro_meeting_messages_fill on public.copro_meeting_messages;
create trigger copro_meeting_messages_fill
  before insert on public.copro_meeting_messages
  for each row execute function public.copro_meeting_messages_fill();

do $$ begin
  alter publication supabase_realtime add table public.copro_meeting_messages;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- Moderators can hide chat messages (same list as 041, plus chat)
create or replace function public.mod_hide_content(
  p_table  text,
  p_row_id uuid,
  p_hide   boolean default true
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_tables text[] := array[
    'posts',
    'post_comments',
    'profile_prompts',
    'profile_media',
    'media_comments',
    'prompt_comments',
    'discussion_posts',
    'copro_spaces',
    'copro_threads',
    'copro_replies',
    'copro_documents',
    'copro_decisions',
    'copro_decision_responses',
    'copro_corroborations',
    'copro_links',
    'copro_notes',
    'copro_meetings',
    'copro_action_items',
    'copro_meeting_messages'
  ];
begin
  if not public.is_moderator(auth.uid()) then
    raise exception 'not authorised';
  end if;
  if not (p_table = any (allowed_tables)) then
    raise exception 'unknown table %', p_table;
  end if;

  if p_table = 'profile_media' then
    execute format('update public.%I set flagged = $1 where id = $2', p_table)
      using p_hide, p_row_id;
  else
    execute format('update public.%I set is_hidden = $1 where id = $2', p_table)
      using p_hide, p_row_id;
  end if;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (
    auth.uid(),
    case when p_hide then 'content_hidden' else 'content_restored' end,
    p_table,
    p_row_id,
    jsonb_build_object()
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) 12-month retention for meeting chat and attendance
-- ─────────────────────────────────────────────────────────────
create or replace function public.purge_old_copro_meeting_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_messages int;
  v_attendance int;
begin
  delete from public.copro_meeting_messages
   where created_at < now() - interval '12 months';
  get diagnostics v_messages = row_count;

  delete from public.copro_meeting_attendance
   where coalesce(left_at, joined_at) < now() - interval '12 months';
  get diagnostics v_attendance = row_count;

  return jsonb_build_object('messages', v_messages, 'attendance', v_attendance);
end;
$$;

-- Only the database itself (the nightly job) runs it
revoke all on function public.purge_old_copro_meeting_data() from public, anon, authenticated;

-- Nightly at 03:15 UTC. Needs the pg_cron extension (Database → Extensions).
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'purge-old-copro-meeting-data',
  '15 3 * * *',
  $$select public.purge_old_copro_meeting_data()$$
);
