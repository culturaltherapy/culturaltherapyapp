"use client";
import * as React from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Profile } from "@/lib/supabase/types";
import { PRESENCE_EMBED, flattenPresence, saveLivedExperiencePresence } from "@/lib/presence";
import { draftBelongsTo } from "@/lib/localDrafts";

type SessionState = {
  userId: string | null;
  profile: Profile | null;
  loading: boolean;
};

export function useSession(): SessionState {
  const [state, setState] = React.useState<SessionState>({
    userId: null,
    profile: null,
    loading: true
  });

  React.useEffect(() => {
    const supa = getSupabaseBrowser();
    if (!supa) {
      setState({ userId: null, profile: null, loading: false });
      return;
    }

    async function load() {
      if (!supa) return;
      const { data: { session } } = await supa.auth.getSession();
      if (!session) {
        setState({ userId: null, profile: null, loading: false });
        return;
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
      setState({ userId: session.user.id, profile: (flattenPresence(profile as any) as Profile | null) ?? null, loading: false });
    }

    load();

    const { data: { subscription } } = supa.auth.onAuthStateChange(() => {
      load();
    });

    return () => subscription.unsubscribe();
  }, []);

  return state;
}
