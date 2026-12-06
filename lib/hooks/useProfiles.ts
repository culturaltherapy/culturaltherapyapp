"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { profiles as mockProfiles } from "@/lib/mock-data";
import { CARER_TAGS, labelFor } from "@/lib/carers/content";
import type { NetworkKind } from "@/lib/networks";
import { matchProfiles, type MatchInput } from "@/lib/matching";

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? v[0] ?? null : v ?? null;
}

// Returns real profiles from Supabase, excluding the current signed-in user.
// With a network, only that network's members are listed, and the tags shown
// are the ones that network may see (carer tags for carers, lived-experience
// tags for lived experience). Falls back to mock data without Supabase.
export function useProfiles(q?: string, network: NetworkKind = "lived_experience") {
  return useQuery({
    queryKey: ["profiles", q, network],
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return mockProfiles; // dev fallback only

      // Find current user so we don't show them their own card
      const { data: { session } } = await supa.auth.getSession();
      const currentUserId = session?.user?.id;

      const tagsEmbed = network === "carers"
        ? "presence_carers(carer_tags)"
        : "presence_lived_experience(experience_tags)";

      let query = (supa as any)
        .from("profiles")
        .select(`id, alias, avatar_url, city, country, descent, id_verified, last_seen_at, ${tagsEmbed}, network_memberships!inner(network, status)`)
        .eq("network_memberships.network", network)
        .eq("network_memberships.status", "active")
        // Only return profiles that have completed onboarding AND have an alias
        // AND aren't deactivated. Partial / abandoned onboardings stay hidden
        // from the network until the user finishes.
        .not("alias", "is", null)
        .not("onboarding_completed_at", "is", null)
        .is("deactivated_at", null)
        .limit(50);

      if (currentUserId) {
        query = query.neq("id", currentUserId);
      }

      if (q?.trim()) {
        query = query.or(`alias.ilike.%${q}%,city.ilike.%${q}%,country.ilike.%${q}%`);
      }

      // My own profile, to work out match % (lived experience only)
      let me: MatchInput | null = null;
      if (currentUserId && network !== "carers") {
        const { data: mine } = await (supa as any)
          .from("profiles")
          .select("city, country, descent, presence_lived_experience(experience_tags)")
          .eq("id", currentUserId)
          .maybeSingle();
        if (mine) {
          me = {
            city: mine.city ?? "",
            country: mine.country ?? "",
            descent: mine.descent ?? [],
            experienceTags: (one(mine.presence_lived_experience) as any)?.experience_tags ?? [],
          };
        }
      }

      const { data, error } = await query;
      if (error) {
        console.error("useProfiles error:", error.message);
        return [];
      }
      if (!data) return [];

      // Shape to match MockProfile for the UI
      return (data as any[]).map((p) => {
        const experienceTags: string[] = network === "carers"
          ? ((one(p.presence_carers) as any)?.carer_tags ?? []).map((id: string) => labelFor(CARER_TAGS, id)).filter(Boolean)
          : (one(p.presence_lived_experience) as any)?.experience_tags ?? [];
        // Carers never see a match figure. Lived experience: lib/matching.ts
        const match = me
          ? matchProfiles(me, { experienceTags, descent: p.descent ?? [], city: p.city ?? "", country: p.country ?? "" })
          : null;
        return {
          id: p.id,
          alias: p.alias ?? "Member",
          avatarColor: "var(--ct-rust)",
          city: p.city ?? "",
          country: p.country ?? "",
          distanceKm: 0,
          matchPct: match ? match.pct : null,
          match,
          descent: p.descent ?? [],
          experienceTags,
          prompt: { question: "What anchors you?", answer: "" },
          idVerified: p.id_verified ?? false,
          src: p.avatar_url,
          lastSeenAt: p.last_seen_at ?? null,
        };
      });
    },
    staleTime: 30_000
  });
}
