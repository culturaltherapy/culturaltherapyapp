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
