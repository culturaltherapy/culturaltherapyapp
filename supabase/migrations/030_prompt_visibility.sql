-- 030_prompt_visibility.sql
--
-- Profile prompts marked 'tribe' were readable by every member (014, 022),
-- and the app saved every prompt as 'tribe'. This follows HANDOFF §7:
--   light prompts  -> public   (any member)
--   medium prompts -> tribe    (members who share a Tribe)
--   heavy prompts  -> private  (owner only)
--
-- 1) Re-label existing answers that still carry the old blanket 'tribe'
--    default, using the question text from lib/mock-data.ts promptLibrary.
-- 2) Enforce 'tribe' / 'village' as Tribe-mates only (shares_tribe, 029).

update public.profile_prompts
   set visibility = 'public'
 where visibility = 'tribe'
   and question = any (array[
    'What anchors you?',
    'A song that always works.',
    'What''s home about home?',
    'A place I''d take a friend who needed to exhale.',
    'First language I dream in.',
    'What makes you happy or brings you peace?',
    'What''s your biggest success story?',
    'What would be your perfect Tribe?',
    'Is peer support / helping others something you would consider?',
    'Would you use your journey to help others?'
  ]);

update public.profile_prompts
   set visibility = 'private'
 where visibility = 'tribe'
   and question = any (array[
    'A part of my story I''m still working out.',
    'What I''ve lived through that I rarely name.',
    'How I carry what I carry.',
    'Have you ever been sectioned before?',
    'How long have you been managing mental health challenges?',
    'If you were professionally diagnosed, do you agree with it?',
    'Does mental health stigma affect you?',
    'Are you comfortable discussing trauma / lived experience here?'
  ]);

drop policy if exists "profile_prompts_select" on public.profile_prompts;
create policy "profile_prompts_select" on public.profile_prompts
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or user_id = auth.uid()
    or (
      is_hidden = false
      and (
        visibility = 'public'
        or (visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id))
      )
    )
  );
