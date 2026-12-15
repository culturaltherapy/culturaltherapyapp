-- 061: A short note with connection requests (up to 200 characters).
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/connection_notes.sql
--
-- Connection requests have always had a "message" column, but the app never
-- let members write one or showed it. Now members can add an optional note
-- (up to 200 characters) when they ask to connect; the other person sees it
-- with the request and in the notification.
--
-- Because the note comes from someone you're not connected with:
--   - it can't be changed after it's sent (either person could edit any
--     column of a request before this)
--   - the recipient can report it; moderators can read a request only once
--     it has been reported, and the report is about the person who sent it

-- 1) Up to 200 characters; blank notes are stored as no note
alter table public.connections drop constraint if exists connections_message_length;
alter table public.connections add constraint connections_message_length
  check (message is null or char_length(message) <= 200) not valid;

create or replace function public.connections_note_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.message := nullif(btrim(coalesce(new.message, '')), '');
  else
    -- The note is fixed once sent
    new.message := old.message;
  end if;
  return new;
end;
$$;
drop trigger if exists connections_note_guard on public.connections;
create trigger connections_note_guard
  before insert or update on public.connections
  for each row execute function public.connections_note_guard();

-- 2) Moderators can read a connection request once it has been reported
drop policy if exists "connections_select_reported" on public.connections;
create policy "connections_select_reported" on public.connections
  for select to authenticated using (
    public.is_moderator(auth.uid())
    and exists (select 1 from public.mod_reports r
                 where r.target_table = 'connections' and r.target_id = connections.id)
  );

-- 3) A reported note is about the person who sent it (for retention, see 052)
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
    when 'connections'              then 'requester_id'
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
