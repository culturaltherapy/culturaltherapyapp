// Drafts and per-person settings kept in the browser (localStorage).
//
// These hold personal details (real name, bio, prompts, diagnosis), so they
// must never carry over from one account to another on a shared device:
// every draft records the account that made it, and everything here is
// cleared on sign-out.

export const LOCAL_DRAFT_KEYS = [
  "ct_onboarding_state_v1",
  "ct_onboarding_step_v2",
  "ct_onboarding_step_v1",
  "ct_pending_profile",
  "ct_join_carers_v1",
  "ct_active_network",
];

/** Removes every per-person draft from this browser. Call before signing out. */
export function clearLocalDrafts() {
  try {
    for (const k of LOCAL_DRAFT_KEYS) localStorage.removeItem(k);
  } catch {}
}

/** A draft belongs to `userId` only if it says so. Drafts with no owner are treated as someone else's. */
export function draftBelongsTo(draft: { ownerId?: string | null } | null | undefined, userId: string | null | undefined) {
  return !!draft && !!userId && draft.ownerId === userId;
}
