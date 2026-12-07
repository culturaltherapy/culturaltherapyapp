"use client";
import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Profile } from "@/lib/supabase/types";
import { PRESENCE_EMBED, flattenPresence, saveLivedExperiencePresence } from "@/lib/presence";
import { draftBelongsTo } from "@/lib/localDrafts";

type SessionState = {
  userId: string | null;
  profile: Profile | null;
  loading: boolean;
};

type SessionData = { userId: string | null; profile: Profile | null };

// One shared copy of "who's signed in and their profile". Every component
// that calls useSession() reads the same cached result, rather than each one
// fetching the profile again (the home page used to fetch it ~28 times).
export const SESSION_KEY = ["session"] as const;

async function loadSession(): Promise<SessionData> {
  const supa = getSupabaseBrowser();
  if (!supa) return { userId: null, profile: null };
  const { data: { session } } = await supa.auth.getSession();
  if (!session) {
    return { userId: null, profile: null };
  }

  // Flush any pending onboarding data saved before email confirmation
  const pending = localStorage.getItem("ct_pending_profile");
  // Only apply it to the account that made it; anyone else's is discarded
  const pendingDraft = (() => { try { return pending ? JSON.parse(pending) : null; } catch { return null; } })();
  if (pending && !draftBelongsTo(pendingDraft, session.user.id)) {
    localStorage.removeItem("ct_pending_profile");
  } else if (pending) {
    try {
      const s = pendingDraft;
      await supa.from("profiles").upsert({
        id: session.user.id,
        alias: s.alias?.trim() || null,
        pronouns: s.pronouns || null,
        descent: s.descent,
        languages: s.languages,
        country: s.country,
        city: s.shareCity ? s.city || null : null,
        accepts_tribe_requests: true,
        accepts_dms: true
      }, { onConflict: "id" });
      await saveLivedExperiencePresence(supa, session.user.id, {
        experienceTags: s.experienceTags ?? [],
        diagnosis: s.diagnosis || null,
        diagnosisVisibility: s.diagnosisVisible ? "tribe" : "private",
      });
      // id_verified is guarded server-side (migration 028).
      await (supa as any).rpc("mark_id_verified_simulated");
      localStorage.removeItem("ct_pending_profile");
    } catch (_) {}
  }

  const { data: profile } = await supa
    .from("profiles")
    .select(`*, ${PRESENCE_EMBED}`)
    .eq("id", session.user.id)
    .single();
  return { userId: session.user.id, profile: (flattenPresence(profile as any) as Profile | null) ?? null };
}

let authListening = false;

export function useSession(): SessionState {
  const qc = useQueryClient();
  const supa = getSupabaseBrowser();
  const q = useQuery({ queryKey: SESSION_KEY, queryFn: loadSession, enabled: !!supa });

  // One listener for the whole app: someone signing in, out, or changing
  // their account refreshes the shared copy (token refreshes don't).
  React.useEffect(() => {
    if (!supa || authListening) return;
    authListening = true;
    supa.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        qc.setQueryData(SESSION_KEY, { userId: null, profile: null });
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        qc.invalidateQueries({ queryKey: SESSION_KEY });
      }
    });
  }, [qc, supa]);

  if (!supa) return { userId: null, profile: null, loading: false };
  return { userId: q.data?.userId ?? null, profile: q.data?.profile ?? null, loading: q.isPending };
}

/** Call after changing your own profile so every screen shows the new details. */
export function useRefreshSession() {
  const qc = useQueryClient();
  return React.useCallback(() => qc.invalidateQueries({ queryKey: SESSION_KEY }), [qc]);
}
