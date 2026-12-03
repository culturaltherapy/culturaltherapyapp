-- 041_coproduction_meetings.sql
-- Co-production spaces, phase 4: video meetings (Zoom Video SDK behind our
-- own screens), attendance (for the monthly video-minutes figure), and
-- action items.
--
-- Joining a meeting needs a short-lived token from the Supabase Edge
-- Function `video-token`, which checks membership with the service role and
-- signs the token with the Zoom SDK secret (never in the app). The session
-- name is random per meeting and only ever handed to members by that function.
--
-- Recording stays off (allow_recording defaults to false and can't be
-- switched on from the app).

-- ─────────────────────────────────────────────────────────────
-- 1) Meetings
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_meetings (
  id               uuid primary key default gen_random_uuid(),
  space_id         uuid not null references public.copro_spaces(id) on delete cascade,
  title            text not null check (char_length(trim(title)) between 3 and 140),
  description      text check (description is null or char_length(description) <= 2000),
  scheduled_for    timestamptz not null,
  duration_minutes int  not null default 60 check (duration_minutes between 15 and 240),
  agenda_note_id   uuid references public.copro_notes(id) on delete set null,
  session_name     text not null unique default ('ct-' || replace(gen_random_uuid()::text, '-', '')),
  status           text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  allow_recording  boolean not null default false,
  created_by       uuid not null references public.profiles(id) on delete cascade,
  started_at       timestamptz,
  ended_at         timestamptz,
  is_hidden        boolean not null default false,
  created_at       timestamptz not null default now()
);
create index if not exists copro_meetings_space_idx on public.copro_meetings (space_id, scheduled_for desc);

alter table public.copro_meetings enable row level security;

-- Members (and moderators) see meetings. session_name is not secret on its
-- own (a token is still needed), but the app never shows it.
drop policy if exists "copro_meetings_select" on public.copro_meetings;
create policy "copro_meetings_select" on public.copro_meetings
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id) and not is_hidden)
  );
drop policy if exists "copro_meetings_insert" on public.copro_meetings;
create policy "copro_meetings_insert" on public.copro_meetings
  for insert to authenticated
  with check (created_by = auth.uid() and public.copro_can_write(space_id)
              and status = 'scheduled' and not allow_recording and not is_hidden
              and started_at is null and ended_at is null
              and (agenda_note_id is null or public.copro_item_space('note', agenda_note_id) = space_id));
-- The organiser or a facilitator can change the details (status changes go through RPCs)
drop policy if exists "copro_meetings_update" on public.copro_meetings;
create policy "copro_meetings_update" on public.copro_meetings
  for update to authenticated
  using (created_by = auth.uid() or public.copro_is_facilitator(space_id))
  with check (created_by = auth.uid() or public.copro_is_facilitator(space_id));
drop policy if exists "copro_meetings_delete" on public.copro_meetings;
create policy "copro_meetings_delete" on public.copro_meetings
  for delete to authenticated
  using ((created_by = auth.uid() or public.copro_is_facilitator(space_id)) and status <> 'live');

create or replace function public.copro_meetings_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and (new.status is distinct from old.status
          or new.allow_recording is distinct from old.allow_recording
          or new.session_name is distinct from old.session_name
          or new.space_id is distinct from old.space_id
          or new.created_by is distinct from old.created_by
          or new.started_at is distinct from old.started_at
          or new.ended_at is distinct from old.ended_at
          or new.is_hidden is distinct from old.is_hidden) then
    raise exception 'That can''t be changed here' using errcode = '42501';
  end if;
  if new.agenda_note_id is not null
     and public.copro_item_space('note', new.agenda_note_id) is distinct from new.space_id then
    raise exception 'The agenda must be a note in this space' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists copro_meetings_guard on public.copro_meetings;
create trigger copro_meetings_guard
  before update on public.copro_meetings
  for each row execute function public.copro_meetings_guard();

-- Tell members when a meeting is scheduled
create or replace function public.copro_meeting_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_title text;
begin
  select title into v_title from public.copro_spaces where id = new.space_id;
  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  select m.user_id, 'copro_meeting_scheduled', new.created_by, 'copro_space', new.space_id,
         jsonb_build_object('space_title', v_title, 'meeting_id', new.id,
                            'meeting_title', new.title, 'scheduled_for', new.scheduled_for)
    from public.copro_members m
   where m.space_id = new.space_id and m.user_id <> new.created_by;
  return new;
end;
$$;
drop trigger if exists copro_meeting_notify on public.copro_meetings;
create trigger copro_meeting_notify
  after insert on public.copro_meetings
  for each row execute function public.copro_meeting_notify();

-- Facilitators (or the organiser) start, end or cancel a meeting
create or replace function public.set_copro_meeting_status(p_meeting uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare m public.copro_meetings%rowtype;
begin
  select * into m from public.copro_meetings where id = p_meeting;
  if m.id is null then raise exception 'Meeting not found'; end if;
  if not (public.copro_is_facilitator(m.space_id) or m.created_by = auth.uid()
          or public.is_moderator(auth.uid())) then
    raise exception 'Only facilitators can do that' using errcode = '42501';
  end if;
  if p_status not in ('live', 'ended', 'cancelled') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  update public.copro_meetings
     set status = p_status,
         started_at = case when p_status = 'live' then coalesce(started_at, now()) else started_at end,
         ended_at = case when p_status in ('ended', 'cancelled') then now() else ended_at end
   where id = p_meeting;
  if p_status in ('ended', 'cancelled') then
    update public.copro_meeting_attendance set left_at = now()
     where meeting_id = p_meeting and left_at is null;
  end if;
end;
$$;
grant execute on function public.set_copro_meeting_status(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2) Attendance (who joined, and minutes used)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_meeting_attendance (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.copro_meetings(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  left_at    timestamptz,
  as_moderator boolean not null default false
);
create index if not exists copro_meeting_attendance_meeting_idx on public.copro_meeting_attendance (meeting_id);
create index if not exists copro_meeting_attendance_joined_idx  on public.copro_meeting_attendance (joined_at);

alter table public.copro_meeting_attendance enable row level security;

-- Members see who attended; written only through the RPCs below
drop policy if exists "copro_meeting_attendance_select" on public.copro_meeting_attendance;
create policy "copro_meeting_attendance_select" on public.copro_meeting_attendance
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or exists (select 1 from public.copro_meetings m where m.id = meeting_id and public.is_copro_member(m.space_id))
  );

create or replace function public.record_copro_meeting_join(p_meeting uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.copro_meetings%rowtype;
  v_id uuid;
  v_mod boolean := public.is_moderator(auth.uid());
begin
  select * into m from public.copro_meetings where id = p_meeting;
  if m.id is null or not (public.is_copro_member(m.space_id) or v_mod) then
    raise exception 'Meeting not found' using errcode = '42501';
  end if;
  -- Close any attendance left open from an earlier tab
  update public.copro_meeting_attendance set left_at = now()
   where meeting_id = p_meeting and user_id = auth.uid() and left_at is null;
  insert into public.copro_meeting_attendance (meeting_id, user_id, as_moderator)
  values (p_meeting, auth.uid(), v_mod and not public.is_copro_member(m.space_id))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_copro_meeting_leave(p_attendance uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.copro_meeting_attendance set left_at = now()
   where id = p_attendance and user_id = auth.uid() and left_at is null;
end;
$$;

-- Monthly video minutes for moderators (the switch-to-LiveKit threshold is
-- about 24,000 participant-minutes a month across both networks).
create or replace function public.copro_video_minutes(p_month date default date_trunc('month', now())::date)
returns table (network text, participant_minutes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(s.networks[1]::text, 'unknown') as network,
         coalesce(sum(greatest(0, extract(epoch from (
           least(coalesce(a.left_at, least(now(), a.joined_at + interval '4 hours')),
                 date_trunc('month', p_month) + interval '1 month')
           - greatest(a.joined_at, date_trunc('month', p_month))
         )) / 60))::bigint, 0) as participant_minutes
    from public.copro_meeting_attendance a
    join public.copro_meetings m on m.id = a.meeting_id
    join public.copro_spaces s on s.id = m.space_id
   where public.is_moderator(auth.uid())
     and a.joined_at < date_trunc('month', p_month) + interval '1 month'
     and coalesce(a.left_at, now()) > date_trunc('month', p_month)
   group by 1;
$$;

grant execute on function public.record_copro_meeting_join(uuid)  to authenticated;
grant execute on function public.record_copro_meeting_leave(uuid) to authenticated;
grant execute on function public.copro_video_minutes(date)        to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Action items
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_action_items (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.copro_spaces(id) on delete cascade,
  meeting_id uuid references public.copro_meetings(id) on delete set null,
  title      text not null check (char_length(trim(title)) between 1 and 300),
  owner_id   uuid references public.profiles(id) on delete set null,
  due_date   date,
  done       boolean not null default false,
  done_at    timestamptz,
  created_by uuid not null references public.profiles(id) on delete cascade,
  is_hidden  boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists copro_action_items_space_idx on public.copro_action_items (space_id, done, due_date);

alter table public.copro_action_items enable row level security;

drop policy if exists "copro_action_items_select" on public.copro_action_items;
create policy "copro_action_items_select" on public.copro_action_items
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id) and not is_hidden)
  );
drop policy if exists "copro_action_items_insert" on public.copro_action_items;
create policy "copro_action_items_insert" on public.copro_action_items
  for insert to authenticated
  with check (created_by = auth.uid() and not is_hidden and public.copro_can_write(space_id));
drop policy if exists "copro_action_items_update" on public.copro_action_items;
create policy "copro_action_items_update" on public.copro_action_items
  for update to authenticated
  using (public.copro_can_write(space_id) or owner_id = auth.uid())
  with check (public.copro_can_write(space_id) or owner_id = auth.uid());
drop policy if exists "copro_action_items_delete" on public.copro_action_items;
create policy "copro_action_items_delete" on public.copro_action_items
  for delete to authenticated
  using (created_by = auth.uid() or public.copro_is_facilitator(space_id));

-- The owner must be a member; the meeting must be in the same space
create or replace function public.copro_action_items_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is not null and not public.is_copro_member(new.space_id, new.owner_id) then
    raise exception 'The person responsible must be a member of this space' using errcode = '42501';
  end if;
  if new.meeting_id is not null
     and (select space_id from public.copro_meetings where id = new.meeting_id) is distinct from new.space_id then
    raise exception 'That meeting isn''t in this space' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.space_id is distinct from old.space_id then
    raise exception 'Action items can''t move between spaces' using errcode = '42501';
  end if;
  new.done_at := case when new.done then coalesce(new.done_at, now()) else null end;
  return new;
end;
$$;
drop trigger if exists copro_action_items_check on public.copro_action_items;
create trigger copro_action_items_check
  before insert or update on public.copro_action_items
  for each row execute function public.copro_action_items_check();

drop trigger if exists copro_action_items_hidden_guard on public.copro_action_items;
create trigger copro_action_items_hidden_guard before update on public.copro_action_items
  for each row execute function public.copro_hidden_guard();

-- ─────────────────────────────────────────────────────────────
-- 4) Notifications: add copro_meeting_scheduled (same list as 039)
-- ─────────────────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in (
    'tribe_request_received',
    'tribe_invitation',
    'tribe_accepted',
    'thread_reply',
    'connection_request',
    'connection_accepted',
    'direct_message',
    'post_comment',
    'post_like',
    'media_comment',
    'media_like',
    'prompt_comment',
    'prompt_like',
    'report_received',
    'report_crisis',
    'mod_call_missed',
    'copro_request_received',
    'copro_invitation',
    'copro_accepted',
    'copro_decision_open',
    'copro_meeting_scheduled'
  ));

-- ─────────────────────────────────────────────────────────────
-- 5) Moderation: hiding meetings and action items (same list as 040)
-- ─────────────────────────────────────────────────────────────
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
    'copro_action_items'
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
