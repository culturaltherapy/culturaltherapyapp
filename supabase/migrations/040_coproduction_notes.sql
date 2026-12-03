-- 040_coproduction_notes.sql
-- Co-production spaces, phase 3: shared notes that several people can edit
-- at once (Yjs documents synced over Supabase Realtime), with version history.
--
-- How live editing works:
--   - The editor state is a Yjs document. Changes are sent between open
--     browsers over a PRIVATE Realtime broadcast channel per note:
--       copro-note:<note_id>        document changes  (send: contributors and up)
--       copro-note-aware:<note_id>  cursors/presence  (send: any member)
--     Realtime Authorization policies below enforce this.
--   - The merged state is saved through save_copro_note_state (contributors
--     and up), which also keeps a readable HTML/text copy, takes a version
--     snapshot at most every 10 minutes, and turns @-mentions into links.
--
-- Notes become a linkable/corroboratable item type ('note').

-- ─────────────────────────────────────────────────────────────
-- 1) Notes and versions
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_notes (
  id             uuid primary key default gen_random_uuid(),
  space_id       uuid not null references public.copro_spaces(id) on delete cascade,
  title          text not null default 'Untitled note' check (char_length(trim(title)) between 1 and 140),
  yjs_state      bytea,
  content_html   text,
  content_text   text,
  created_by     uuid not null references public.profiles(id) on delete cascade,
  last_edited_by uuid references public.profiles(id) on delete set null,
  is_hidden      boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists copro_notes_space_idx on public.copro_notes (space_id, updated_at desc);

create table if not exists public.copro_note_versions (
  id           uuid primary key default gen_random_uuid(),
  note_id      uuid not null references public.copro_notes(id) on delete cascade,
  content_html text not null,
  content_text text,
  label        text check (label is null or char_length(label) <= 140),
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists copro_note_versions_note_idx on public.copro_note_versions (note_id, created_at desc);

alter table public.copro_notes         enable row level security;
alter table public.copro_note_versions enable row level security;

-- Reading: members see notes (moderators see everything). The raw Yjs state
-- is loaded through get_copro_note_state so the client gets base64.
drop policy if exists "copro_notes_select" on public.copro_notes;
create policy "copro_notes_select" on public.copro_notes
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id) and (not is_hidden or created_by = auth.uid()))
  );
drop policy if exists "copro_notes_insert" on public.copro_notes;
create policy "copro_notes_insert" on public.copro_notes
  for insert to authenticated
  with check (created_by = auth.uid() and not is_hidden and public.copro_can_write(space_id)
              and yjs_state is null and content_html is null);
-- Renaming: contributors and up. Content changes go through the RPC.
drop policy if exists "copro_notes_update" on public.copro_notes;
create policy "copro_notes_update" on public.copro_notes
  for update to authenticated
  using (public.copro_can_write(space_id)) with check (public.copro_can_write(space_id));
drop policy if exists "copro_notes_delete" on public.copro_notes;
create policy "copro_notes_delete" on public.copro_notes
  for delete to authenticated
  using (created_by = auth.uid() or public.copro_is_facilitator(space_id));

create or replace function public.copro_notes_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and (new.is_hidden is distinct from old.is_hidden
          or new.space_id is distinct from old.space_id
          or new.created_by is distinct from old.created_by
          or new.yjs_state is distinct from old.yjs_state
          or new.content_html is distinct from old.content_html
          or new.content_text is distinct from old.content_text) then
    raise exception 'Note content is saved by the editor' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists copro_notes_guard on public.copro_notes;
create trigger copro_notes_guard
  before update on public.copro_notes
  for each row execute function public.copro_notes_guard();

drop policy if exists "copro_note_versions_select" on public.copro_note_versions;
create policy "copro_note_versions_select" on public.copro_note_versions
  for select to authenticated using (
    exists (select 1 from public.copro_notes n where n.id = note_id)
  );
-- Versions are written by save_copro_note_state / save_copro_note_version.

-- ─────────────────────────────────────────────────────────────
-- 2) Notes as linkable items
-- ─────────────────────────────────────────────────────────────
create or replace function public.copro_item_space(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case p_type
    when 'thread'   then (select space_id from public.copro_threads   where id = p_id)
    when 'reply'    then (select t.space_id from public.copro_replies r
                            join public.copro_threads t on t.id = r.thread_id where r.id = p_id)
    when 'document' then (select space_id from public.copro_documents where id = p_id)
    when 'decision' then (select space_id from public.copro_decisions where id = p_id)
    when 'note'     then (select space_id from public.copro_notes     where id = p_id)
  end;
$$;

alter table public.copro_links drop constraint if exists copro_links_from_type_check;
alter table public.copro_links add  constraint copro_links_from_type_check
  check (from_type in ('thread', 'reply', 'document', 'decision', 'note'));
alter table public.copro_links drop constraint if exists copro_links_to_type_check;
alter table public.copro_links add  constraint copro_links_to_type_check
  check (to_type in ('thread', 'reply', 'document', 'decision', 'note'));
alter table public.copro_corroborations drop constraint if exists copro_corroborations_item_type_check;
alter table public.copro_corroborations add  constraint copro_corroborations_item_type_check
  check (item_type in ('thread', 'reply', 'document', 'decision', 'note'));

-- Links made by typing @ in a note are kept in step with the note
alter table public.copro_links add column if not exists from_mention boolean not null default false;

drop trigger if exists copro_notes_cleanup on public.copro_notes;
create trigger copro_notes_cleanup after delete on public.copro_notes
  for each row execute function public.copro_item_cleanup('note');

-- ─────────────────────────────────────────────────────────────
-- 3) Loading and saving
-- ─────────────────────────────────────────────────────────────
create or replace function public.get_copro_note_state(p_note uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare n public.copro_notes%rowtype;
begin
  select * into n from public.copro_notes where id = p_note;
  if n.id is null or not (public.is_copro_member(n.space_id) or public.is_moderator(auth.uid()))
     or (n.is_hidden and not public.is_moderator(auth.uid()) and n.created_by <> auth.uid()) then
    raise exception 'Note not found' using errcode = '42501';
  end if;
  return encode(n.yjs_state, 'base64');
end;
$$;

create or replace function public.save_copro_note_state(
  p_note     uuid,
  p_state    text,            -- base64 Yjs update (full state)
  p_html     text,
  p_text     text,
  p_mentions jsonb default '[]'::jsonb   -- [{ "type": "document", "id": "…" }, …]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  n public.copro_notes%rowtype;
  v_last timestamptz;
  m jsonb;
begin
  select * into n from public.copro_notes where id = p_note;
  if n.id is null or n.is_hidden or not public.copro_can_write(n.space_id, v_uid) then
    raise exception 'You can''t edit this note' using errcode = '42501';
  end if;
  if octet_length(decode(p_state, 'base64')) > 5242880 then
    raise exception 'This note is too large to save' using errcode = '22023';
  end if;

  update public.copro_notes
     set yjs_state = decode(p_state, 'base64'),
         content_html = left(p_html, 2000000),
         content_text = left(p_text, 1000000),
         last_edited_by = v_uid,
         updated_at = now()
   where id = p_note;

  -- A version at most every 10 minutes while people are editing
  select max(created_at) into v_last from public.copro_note_versions where note_id = p_note;
  if coalesce(p_text, '') <> '' and (v_last is null or v_last < now() - interval '10 minutes') then
    insert into public.copro_note_versions (note_id, content_html, content_text, created_by)
    values (p_note, left(p_html, 2000000), left(p_text, 1000000), v_uid);
  end if;

  -- @-mentions become links from this note (and disappear when removed)
  delete from public.copro_links
   where from_type = 'note' and from_id = p_note and from_mention
     and not exists (
       select 1 from jsonb_array_elements(coalesce(p_mentions, '[]'::jsonb)) e
        where e->>'type' = copro_links.to_type and e->>'id' = copro_links.to_id::text);
  for m in select * from jsonb_array_elements(coalesce(p_mentions, '[]'::jsonb)) loop
    if m->>'type' in ('thread', 'document', 'decision', 'note')
       and (m->>'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       and public.copro_item_space(m->>'type', (m->>'id')::uuid) = n.space_id
       and not ((m->>'type') = 'note' and (m->>'id')::uuid = p_note)
       and not exists (select 1 from public.copro_links l
                        where l.from_type = 'note' and l.from_id = p_note
                          and l.to_type = m->>'type' and l.to_id = (m->>'id')::uuid) then
      insert into public.copro_links (space_id, from_type, from_id, to_type, to_id, created_by, from_mention)
      values (n.space_id, 'note', p_note, m->>'type', (m->>'id')::uuid, v_uid, true);
    end if;
  end loop;
end;
$$;

-- "Save a version" with a label, on request
create or replace function public.save_copro_note_version(p_note uuid, p_label text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare n public.copro_notes%rowtype;
begin
  select * into n from public.copro_notes where id = p_note;
  if n.id is null or not public.copro_can_write(n.space_id) then
    raise exception 'You can''t edit this note' using errcode = '42501';
  end if;
  insert into public.copro_note_versions (note_id, content_html, content_text, label, created_by)
  values (p_note, coalesce(n.content_html, ''), n.content_text, nullif(trim(p_label), ''), auth.uid());
end;
$$;

grant execute on function public.get_copro_note_state(uuid)                         to authenticated;
grant execute on function public.save_copro_note_state(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.save_copro_note_version(uuid, text)                to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) Realtime Authorization for the private note channels
-- ─────────────────────────────────────────────────────────────
-- Note id from a topic like "copro-note:<uuid>" or "copro-note-aware:<uuid>"
create or replace function public.copro_topic_note(p_topic text, p_prefix text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select case
    when p_topic ~ ('^' || p_prefix || ':[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    then (split_part(p_topic, ':', 2))::uuid
  end;
$$;
grant execute on function public.copro_topic_note(text, text) to authenticated;

create or replace function public.copro_note_space(p_note uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select space_id from public.copro_notes where id = p_note and not is_hidden;
$$;
grant execute on function public.copro_note_space(uuid) to authenticated;

-- Receive: any member of the note's space
drop policy if exists "copro_note_channels_receive" on realtime.messages;
create policy "copro_note_channels_receive" on realtime.messages
  for select to authenticated using (
    realtime.messages.extension = 'broadcast'
    and public.is_copro_member(public.copro_note_space(coalesce(
          public.copro_topic_note(realtime.topic(), 'copro-note'),
          public.copro_topic_note(realtime.topic(), 'copro-note-aware'))))
  );

-- Send document changes: contributors and facilitators only
drop policy if exists "copro_note_channels_send_doc" on realtime.messages;
create policy "copro_note_channels_send_doc" on realtime.messages
  for insert to authenticated with check (
    realtime.messages.extension = 'broadcast'
    and public.copro_can_write(public.copro_note_space(public.copro_topic_note(realtime.topic(), 'copro-note')))
  );

-- Send cursors/presence: any member (observers can be seen reading)
drop policy if exists "copro_note_channels_send_aware" on realtime.messages;
create policy "copro_note_channels_send_aware" on realtime.messages
  for insert to authenticated with check (
    realtime.messages.extension = 'broadcast'
    and public.is_copro_member(public.copro_note_space(public.copro_topic_note(realtime.topic(), 'copro-note-aware')))
  );

-- ─────────────────────────────────────────────────────────────
-- 5) Moderation: hiding notes (same list as 039, plus copro_notes)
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
    'copro_notes'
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
