-- 056: Voice notes, pictures and short videos as profile prompt answers.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/prompt_media.sql
--
-- A prompt can now be answered with words, or with one voice note (up to
-- 5 minutes), picture or video (up to 2 minutes) plus an optional caption.
-- Both networks (lived experience and carers).
--
-- The files live in a PRIVATE bucket, 'prompt-media', at
-- "<owner user_id>/<file>". Nobody can read a file unless they can read the
-- prompt that uses it: the read rule looks the file up in profile_prompts,
-- and that lookup goes through profile_prompts' own rules (network, Tribe-only
-- and private prompts, blocks, hidden by a moderator). So a "Deeper" prompt's
-- voice note is only playable by the member's Tribe, a "Heavy" one only by
-- the member (and moderators), exactly like the words.

-- 1) Media columns on prompts
alter table public.profile_prompts
  add column if not exists media_kind text,
  add column if not exists media_path text,
  add column if not exists media_mime text,
  add column if not exists media_duration_s integer,
  add column if not exists media_size bigint;

alter table public.profile_prompts drop constraint if exists profile_prompts_media_kind_check;
alter table public.profile_prompts add constraint profile_prompts_media_kind_check
  check (media_kind is null or media_kind in ('audio', 'image', 'video'));

-- Media fields go together, and the file must be in the owner's own folder
alter table public.profile_prompts drop constraint if exists profile_prompts_media_complete_check;
alter table public.profile_prompts add constraint profile_prompts_media_complete_check
  check (
    (media_kind is null and media_path is null)
    or (media_kind is not null and media_path is not null
        and split_part(media_path, '/', 1) = user_id::text)
  );

-- Length limits (a few seconds' grace for rounding)
alter table public.profile_prompts drop constraint if exists profile_prompts_media_length_check;
alter table public.profile_prompts add constraint profile_prompts_media_length_check
  check (
    media_duration_s is null
    or (media_kind = 'audio' and media_duration_s between 0 and 305)
    or (media_kind = 'video' and media_duration_s between 0 and 125)
  );

-- An answer needs words or media
alter table public.profile_prompts drop constraint if exists profile_prompts_has_answer_check;
alter table public.profile_prompts add constraint profile_prompts_has_answer_check
  check (length(btrim(answer)) > 0 or media_path is not null) not valid;

create index if not exists profile_prompts_media_path_idx
  on public.profile_prompts (media_path) where media_path is not null;

-- 2) The private bucket. 200 MB covers a 2-minute phone video; pictures are
-- shrunk in the browser before upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'prompt-media', 'prompt-media', false, 209715200,
  array[
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/x-wav',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3) Storage rules
drop policy if exists "prompt_media_read" on storage.objects;
create policy "prompt_media_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'prompt-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_moderator(auth.uid())
      -- Runs with profile_prompts' own read rules, so prompt visibility,
      -- networks, blocks and hiding all apply to the file too
      or exists (select 1 from public.profile_prompts pp where pp.media_path = storage.objects.name)
    )
  );

drop policy if exists "prompt_media_upload" on storage.objects;
create policy "prompt_media_upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'prompt-media' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "prompt_media_update" on storage.objects;
create policy "prompt_media_update" on storage.objects
  for update to authenticated using (
    bucket_id = 'prompt-media' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "prompt_media_delete" on storage.objects;
create policy "prompt_media_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'prompt-media' and (storage.foldername(name))[1] = auth.uid()::text
  );
