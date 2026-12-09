-- 048: Members suggest new discussion rooms; moderators approve or decline.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/room_suggestions.sql
--
--   discussion_room_suggestions   one row per suggestion (pending / approved / declined)
--   suggest_discussion_room()     a member suggests a room in a network they belong to
--   review_room_suggestion()      a moderator approves (creates the room) or declines
--   notifications                 moderators hear about new suggestions; the member
--                                 hears the outcome, with the moderator's note
--
-- A member can have at most 3 suggestions waiting at once.

-- ─────────────────────────────────────────────────────────────
-- 1) Suggestions
-- ─────────────────────────────────────────────────────────────
create table if not exists public.discussion_room_suggestions (
  id           uuid primary key default gen_random_uuid(),
  network      public.network_kind not null,
  title        text not null check (char_length(btrim(title)) between 3 and 60),
  blurb        text check (blurb is null or char_length(blurb) <= 140),
  reason       text not null check (char_length(btrim(reason)) between 10 and 1000),
  is_chat      boolean not null default false,
  suggested_by uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by  uuid references public.profiles(id) on delete set null,
  review_note  text check (review_note is null or char_length(review_note) <= 1000),
  reviewed_at  timestamptz,
  room_id      uuid references public.discussion_rooms(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists discussion_room_suggestions_status_idx
  on public.discussion_room_suggestions (status, created_at);
create index if not exists discussion_room_suggestions_by_idx
  on public.discussion_room_suggestions (suggested_by, created_at desc);

alter table public.discussion_room_suggestions enable row level security;

-- Members see their own suggestions; moderators see all. All writes go
-- through the functions below, so there are no insert/update policies.
drop policy if exists "room_suggestions_select" on public.discussion_room_suggestions;
create policy "room_suggestions_select" on public.discussion_room_suggestions
  for select to authenticated using (
    suggested_by = auth.uid() or public.is_moderator(auth.uid())
  );

-- ─────────────────────────────────────────────────────────────
-- 2) Notification kinds (list from 041, plus three new ones)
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
    'copro_meeting_scheduled',
    'room_suggestion_received',
    'room_suggestion_approved',
    'room_suggestion_declined'
  ));

-- ─────────────────────────────────────────────────────────────
-- 3) A member suggests a room
-- ─────────────────────────────────────────────────────────────
create or replace function public.suggest_discussion_room(
  p_network public.network_kind,
  p_title   text,
  p_blurb   text,
  p_reason  text,
  p_is_chat boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_alias text;
begin
  if auth.uid() is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if not public.in_network(auth.uid(), p_network) then
    raise exception 'You can only suggest rooms in a network you belong to' using errcode = '42501';
  end if;
  if (select count(*) from public.discussion_room_suggestions
       where suggested_by = auth.uid() and status = 'pending') >= 3 then
    raise exception 'You already have 3 suggestions waiting. Please wait for those to be reviewed.' using errcode = '22023';
  end if;

  insert into public.discussion_room_suggestions (network, title, blurb, reason, is_chat, suggested_by)
  values (p_network, btrim(p_title), nullif(btrim(coalesce(p_blurb, '')), ''), btrim(p_reason),
          coalesce(p_is_chat, false), auth.uid())
  returning id into v_id;

  select alias into v_alias from public.profiles where id = auth.uid();

  -- Tell every moderator
  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  select p.id, 'room_suggestion_received', auth.uid(), 'room_suggestion', v_id,
         jsonb_build_object('title', btrim(p_title), 'network', p_network)
    from public.profiles p
   where p.is_moderator and p.id <> auth.uid();

  return v_id;
end;
$$;

grant execute on function public.suggest_discussion_room(public.network_kind, text, text, text, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) A moderator approves (creating the room) or declines
-- ─────────────────────────────────────────────────────────────
-- On approval the moderator may tidy the title, description and type first.
create or replace function public.review_room_suggestion(
  p_id      uuid,
  p_approve boolean,
  p_note    text default null,
  p_title   text default null,
  p_blurb   text default null,
  p_is_chat boolean default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.discussion_room_suggestions;
  v_room uuid;
  v_title text;
begin
  if not public.is_moderator(auth.uid()) then
    raise exception 'Only moderators can review room suggestions' using errcode = '42501';
  end if;

  select * into s from public.discussion_room_suggestions where id = p_id for update;
  if not found then
    raise exception 'Suggestion not found' using errcode = 'P0002';
  end if;
  if s.status <> 'pending' then
    raise exception 'This suggestion has already been reviewed' using errcode = '22023';
  end if;

  v_title := coalesce(nullif(btrim(coalesce(p_title, '')), ''), s.title);

  if p_approve then
    if char_length(v_title) not between 3 and 60 then
      raise exception 'Room names need 3 to 60 characters' using errcode = '22023';
    end if;
    insert into public.discussion_rooms (title, blurb, motif, is_chat, networks)
    values (
      v_title,
      coalesce(nullif(btrim(coalesce(p_blurb, '')), ''), s.blurb),
      -- One motif tradition per network surface
      case when s.network = 'carers' then 'ubuntu' else 'funtunfunefu' end,
      coalesce(p_is_chat, s.is_chat),
      array[s.network]
    )
    returning id into v_room;
  end if;

  update public.discussion_room_suggestions
     set status      = case when p_approve then 'approved' else 'declined' end,
         reviewed_by = auth.uid(),
         review_note = nullif(btrim(coalesce(p_note, '')), ''),
         reviewed_at = now(),
         room_id     = v_room
   where id = p_id;

  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  values (s.suggested_by,
          case when p_approve then 'room_suggestion_approved' else 'room_suggestion_declined' end,
          auth.uid(), 'room_suggestion', p_id,
          jsonb_build_object('title', v_title, 'network', s.network, 'room_id', v_room,
                             'note', nullif(btrim(coalesce(p_note, '')), '')));

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (auth.uid(),
          case when p_approve then 'room_suggestion_approved' else 'room_suggestion_declined' end,
          'room_suggestion', p_id,
          jsonb_build_object('title', v_title, 'network', s.network, 'room_id', v_room));

  return v_room;
end;
$$;

grant execute on function public.review_room_suggestion(uuid, boolean, text, text, text, boolean) to authenticated;
