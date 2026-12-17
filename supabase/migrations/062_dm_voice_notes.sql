-- 062: Voice notes in direct messages (up to 5 minutes).
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/dm_voice_notes.sql
--
-- A message can now be a voice note, with optional words alongside it.
-- The recordings live in a PRIVATE bucket, 'dm-media', at
-- "<thread id>/<sender id>/<file>":
--   - only the two people in the conversation can play them
--   - only the sender can add them, and only to a conversation they're in
--     with an accepted connection (the same rule as text messages)
--   - recordings can't be changed or deleted from the app, like messages
--   - when a conversation is reported (059), its voice notes are included
--     in the copy, and moderators can play those, and only those
-- The notification and email say "Voice note (1:23)" rather than any words.

-- 1) Voice note columns on messages
alter table public.dm_messages
  add column if not exists media_kind text,
  add column if not exists media_path text,
  add column if not exists media_mime text,
  add column if not exists media_duration_s integer;

alter table public.dm_messages drop constraint if exists dm_messages_media_check;
alter table public.dm_messages add constraint dm_messages_media_check check (
  (media_kind is null and media_path is null)
  or (media_kind = 'audio' and media_path is not null
      and split_part(media_path, '/', 1) = thread_id::text
      and split_part(media_path, '/', 2) = sender_id::text
      and (media_duration_s is null or media_duration_s between 0 and 305))
);

-- A message needs words or a voice note (was: words only)
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
     where con.conrelid = 'public.dm_messages'::regclass and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%length(TRIM(BOTH FROM body))%'
  loop
    execute format('alter table public.dm_messages drop constraint %I', c);
  end loop;
end $$;
alter table public.dm_messages drop constraint if exists dm_messages_has_content;
alter table public.dm_messages add constraint dm_messages_has_content
  check (length(btrim(body)) > 0 or media_path is not null);

-- 2) The private bucket (5 minutes of voice is a few MB; 25 MB leaves room)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dm-media', 'dm-media', false, 26214400,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/x-wav']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- First folder of a path as a thread id (null if it isn't a uuid)
create or replace function public.dm_path_thread(p_name text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
  end;
$$;
grant execute on function public.dm_path_thread(text) to authenticated;

-- Can the signed-in member send messages in this conversation?
create or replace function public.can_send_dm(p_thread uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.dm_threads t
     where t.id = p_thread
       and (t.user_a = auth.uid() or t.user_b = auth.uid())
       and public.are_connected(auth.uid(), case when t.user_a = auth.uid() then t.user_b else t.user_a end)
  );
$$;
grant execute on function public.can_send_dm(uuid) to authenticated;

-- 3) Storage rules (the copy of a reported conversation needs its voice
-- notes recorded first: see section 4)
alter table public.mod_report_messages
  add column if not exists media_kind text,
  add column if not exists media_path text,
  add column if not exists media_duration_s integer;
create index if not exists mod_report_messages_media_idx
  on public.mod_report_messages (media_path) where media_path is not null;

drop policy if exists "dm_media_read" on storage.objects;
create policy "dm_media_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'dm-media'
    and (
      public.is_dm_participant(public.dm_path_thread(name))
      or (public.is_moderator(auth.uid())
          and exists (select 1 from public.mod_report_messages rm where rm.media_path = storage.objects.name))
    )
  );

drop policy if exists "dm_media_upload" on storage.objects;
create policy "dm_media_upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'dm-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.can_send_dm(public.dm_path_thread(name))
  );
-- No update or delete rules: recordings can't be changed or removed from the app

-- 4) Reported conversations keep their voice notes (059)

create or replace function public.mod_reports_copy_dm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.target_table is distinct from 'dm_threads' then return new; end if;
  insert into public.mod_report_messages
    (report_id, seq, message_id, sender_id, sender_alias, body, sent_at, media_kind, media_path, media_duration_s)
  select new.id,
         row_number() over (order by m.created_at, m.id),
         m.id, m.sender_id, p.alias, m.body, m.created_at,
         m.media_kind, m.media_path, m.media_duration_s
    from public.dm_messages m
    left join public.profiles p on p.id = m.sender_id
   where m.thread_id = new.target_id;
  return new;
end;
$$;

-- 5) Notifications and emails: describe a voice note instead of quoting words
create or replace function public.dm_excerpt(p_body text, p_media_kind text, p_duration integer)
returns text
language sql
immutable
as $$
  select case
    when p_media_kind = 'audio' then
      'Voice note' || coalesce(' (' || (p_duration / 60) || ':' || lpad((p_duration % 60)::text, 2, '0') || ')', '')
      || case when length(btrim(coalesce(p_body, ''))) > 0 then ': ' || left(p_body, 180) else '' end
    else left(p_body, 200)
  end;
$$;

create or replace function public.on_dm_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient_id   uuid;
  v_recipient_mail text;
  v_recipient_opt  boolean;
  v_sender_alias   text;
  v_recent_count   int;
  v_excerpt        text := public.dm_excerpt(new.body, new.media_kind, new.media_duration_s);
begin
  select case when user_a = new.sender_id then user_b else user_a end
    into v_recipient_id
    from public.dm_threads where id = new.thread_id;

  if v_recipient_id is null then return new; end if;

  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  values (
    v_recipient_id,
    'direct_message',
    new.sender_id,
    'dm_thread',
    new.thread_id,
    jsonb_build_object('excerpt', v_excerpt)
  );

  update public.dm_threads
     set last_message_at = new.created_at
   where id = new.thread_id;

  select email_on_dm into v_recipient_opt
    from public.profiles where id = v_recipient_id;
  if v_recipient_opt is distinct from true then return new; end if;

  select email into v_recipient_mail
    from auth.users where id = v_recipient_id;
  if v_recipient_mail is null then return new; end if;

  -- At most one message email per conversation every 15 minutes
  select count(*) into v_recent_count
    from public.account_email_queue
   where user_id = v_recipient_id
     and template = 'direct_message'
     and (payload->>'thread_id')::uuid = new.thread_id
     and created_at > now() - interval '15 minutes';

  if v_recent_count > 0 then return new; end if;

  select alias into v_sender_alias
    from public.profiles where id = new.sender_id;

  insert into public.account_email_queue (user_id, to_email, template, payload)
  values (
    v_recipient_id,
    v_recipient_mail,
    'direct_message',
    jsonb_build_object(
      'thread_id',     new.thread_id,
      'sender_alias',  coalesce(v_sender_alias, 'A member'),
      'excerpt',       v_excerpt
    )
  );

  return new;
end;
$$;
