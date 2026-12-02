-- 036_prompts_owner_network.sql
-- Tighten who can read profile prompts.
--
-- 032 checked that the VIEWER is in the prompt's network, but not that the
-- prompt's OWNER is. So a prompt saved under a network its owner isn't (or
-- is no longer) a member of stayed readable there, and blocked members could
-- still read each other's prompts by querying the table directly.
--
-- Now a prompt is readable by others only when:
--   - its owner is an active member of the prompt's network (leaving a
--     network hides your prompts in it),
--   - neither person has blocked the other,
--   - and the existing rules still pass (not hidden, viewer in the network,
--     public, or Tribe/Village shared with the owner).
-- Owners and moderators still see everything, as before.

drop policy if exists "profile_prompts_select" on public.profile_prompts;
create policy "profile_prompts_select" on public.profile_prompts
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or user_id = auth.uid()
    or (
      is_hidden = false
      and public.in_network(auth.uid(), profile_prompts.network)
      and public.in_network(profile_prompts.user_id, profile_prompts.network)
      and not public.is_blocked(auth.uid(), profile_prompts.user_id)
      and (
        visibility = 'public'
        or (visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id))
      )
    )
  );

-- ─────────────────────────────────────────────────────────────
-- Same rule for the network-specific details on a profile: lived
-- experience tags, diagnosis and carer details are only readable by others
-- while their owner is an active member of that network. (Found on 2 Dec:
-- details copied onto an account outside the network stayed readable.)
-- ─────────────────────────────────────────────────────────────
drop policy if exists "presence_le_select" on public.presence_lived_experience;
create policy "presence_le_select" on public.presence_lived_experience
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (public.in_network(auth.uid(), 'lived_experience')
        and public.in_network(user_id, 'lived_experience')
        and not public.is_blocked(auth.uid(), user_id))
  );

drop policy if exists "le_diagnosis_select" on public.lived_experience_diagnosis;
create policy "le_diagnosis_select" on public.lived_experience_diagnosis
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (
      public.in_network(auth.uid(), 'lived_experience')
      and public.in_network(user_id, 'lived_experience')
      and not public.is_blocked(auth.uid(), user_id)
      and (diagnosis_visibility = 'public'
           or (diagnosis_visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id)))
    )
  );

drop policy if exists "presence_carers_select" on public.presence_carers;
create policy "presence_carers_select" on public.presence_carers
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (
      public.in_network(auth.uid(), 'carers')
      and public.in_network(user_id, 'carers')
      and not public.is_blocked(auth.uid(), user_id)
      and (tags_visibility = 'public'
           or (tags_visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id)))
    )
  );
