"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { tribes as mockTribes } from "@/lib/mock-data";
import { spaceInNetwork, type NetworkKind } from "@/lib/networks";

// ─────────────────────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────────────────────

export function useMyTribes() {
  return useQuery({
    queryKey: ["tribes", "mine"],
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return mockTribes;

      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];

      const { data, error } = await (supa as any)
        .from("tribe_members")
        .select("tribe_id, role, tribes(id, name, blurb, color, motif, owner_id)")
        .eq("user_id", session.user.id);

      if (error) {
        console.error("useMyTribes error:", error.message);
        return [];
      }
      return (data ?? []).map((m: any) => m.tribes).filter(Boolean);
    }
  });
}

export function useTribe(id: string) {
  return useQuery({
    queryKey: ["tribe", id],
    enabled: !!id,
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return mockTribes.find((t) => t.id === id) ?? mockTribes[0];

      // 1. Fetch the tribe itself. Use maybeSingle so 0 rows returns null
      //    instead of erroring (which single() does).
      const { data: tribe, error } = await (supa as any)
        .from("tribes")
        .select("id, name, blurb, color, motif, owner_id, created_at")
        .eq("id", id)
        .maybeSingle();

      if (error) console.error("useTribe error:", error.message);
      if (!tribe) return null;

      // 2. Fetch members separately so RLS on tribe_members doesn't break
      //    the parent tribe load. Non-members will see empty here.
      const { data: members } = await (supa as any)
        .from("tribe_members")
        .select("user_id, role")
        .eq("tribe_id", id);

      const memberIds: string[] = (members ?? []).map((m: any) => m.user_id);

      // 3. Look up profiles for any member ids we can see.
      let profiles: any[] = [];
      if (memberIds.length > 0) {
        const { data: profs } = await (supa as any)
          .from("profiles")
          .select("id, alias, avatar_url")
          .in("id", memberIds);
        profiles = profs ?? [];
      }

      const profileMap = new Map(profiles.map((p: any) => [p.id, p]));
      const tribe_members = (members ?? []).map((m: any) => ({
        user_id: m.user_id,
        role: m.role,
        profiles: profileMap.get(m.user_id) ?? null,
      }));

      return { ...tribe, tribe_members };
    }
  });
}

export function useVillageThreads(tribeId: string) {
  return useQuery({
    queryKey: ["village_threads", tribeId],
    enabled: !!tribeId,
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];

      const { data } = await (supa as any)
        .from("village_threads")
        .select("*, profiles(alias, avatar_url)")
        .eq("tribe_id", tribeId)
        .order("created_at", { ascending: false })
        .limit(50);

      return data ?? [];
    }
  });
}

/** Public-ish list of tribes the user is not in — for the "Discover" section. */
export function useDiscoverTribes(network?: NetworkKind) {
  return useQuery({
    queryKey: ["tribes", "discover", network ?? "all"],
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];

      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];

      // Get tribes user is already in
      const { data: myMemberships } = await (supa as any)
        .from("tribe_members")
        .select("tribe_id")
        .eq("user_id", session.user.id);

      const myTribeIds: string[] = (myMemberships ?? []).map((m: any) => m.tribe_id);

      // All tribes I'm not already in
      let q = (supa as any).from("tribes").select("*").limit(30);
      if (myTribeIds.length > 0) {
        q = q.not("id", "in", `(${myTribeIds.join(",")})`);
      }
      const { data, error } = await q;
      if (error) {
        console.error("useDiscoverTribes error:", error.message);
        return [];
      }
      return (data ?? []).filter((t: any) => !network || spaceInNetwork(t.networks, network));
    }
  });
}

/** Pending tribe_requests visible to the current user (theirs + ones for tribes they own). */
export function usePendingTribeRequests() {
  return useQuery({
    queryKey: ["tribe_requests", "pending"],
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];

      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];

      // 1. Fetch requests + tribe metadata (tribes FK works fine).
      //    Don't embed profiles — the FK on tribe_requests.user_id points
      //    to auth.users not profiles, so PostgREST can't resolve it.
      const { data: requests, error } = await (supa as any)
        .from("tribe_requests")
        .select(`
          id, tribe_id, user_id, initiated_by, message, status, created_at,
          tribes(id, name, blurb, color, motif, owner_id)
        `)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("usePendingTribeRequests error:", error.message);
        return [];
      }

      if (!requests || requests.length === 0) return [];

      // 2. Look up requester profiles in a separate query.
      const requesterIds = Array.from(new Set(requests.map((r: any) => r.user_id)));
      const { data: profiles } = await (supa as any)
        .from("profiles")
        .select("id, alias, avatar_url, city, country")
        .in("id", requesterIds);

      const profileMap = new Map<string, any>(
        (profiles ?? []).map((p: any) => [p.id, p])
      );

      const enriched = requests.map((r: any) => ({
        ...r,
        requester: profileMap.get(r.user_id) ?? null,
      }));

      // Defensive client-side filter (RLS already handles this server-side).
      return enriched.filter((r: any) =>
        r.user_id === session.user.id ||
        r.initiated_by === session.user.id ||
        r.tribes?.owner_id === session.user.id
      );
    }
  });
}

/**
 * Does the current signed-in user share at least one tribe with the given user?
 *
 * Cleverly relies on the RLS policy on tribe_members: a viewer can only SELECT
 * tribe_members rows for tribes they're also a member of. So counting visible
 * rows for `otherUserId` directly tells us whether we share a tribe.
 */
export function useSharesTribeWith(otherUserId: string | null | undefined) {
  return useQuery({
    queryKey: ["shares_tribe", otherUserId],
    enabled: !!otherUserId,
    queryFn: async () => {
      const supa = getSupabaseBrowser();
      if (!supa || !otherUserId) return false;
      const { count } = await (supa as any)
        .from("tribe_members")
        .select("tribe_id", { count: "exact", head: true })
        .eq("user_id", otherUserId);
      return (count ?? 0) > 0;
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Writes
// ─────────────────────────────────────────────────────────────────────────────

export function useCreateTribe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, blurb, color, motif, network }: {
      name: string; blurb?: string; color?: string; motif?: string; network?: NetworkKind;
    }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data, error } = await (supa as any).rpc("create_tribe", {
        p_name: name,
        p_blurb: blurb ?? null,
        p_color: color ?? "#2f4a32",
        p_motif: motif ?? "Ubuntu",
        // Only sent for carers Tribes, so the call also works before migration 033.
        ...(network && network !== "lived_experience" ? { p_network: network } : {}),
      });
      if (error) throw error;
      return data as string; // new tribe id
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tribes", "mine"] });
      qc.invalidateQueries({ queryKey: ["tribes", "discover"] });
    }
  });
}

export function usePostThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ tribeId, title, body }: {
      tribeId: string; title: string; body: string;
    }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data: { session } } = await supa.auth.getSession();
      if (!session) throw new Error("Not signed in");

      const { data, error } = await (supa as any).from("village_threads").insert({
        tribe_id: tribeId,
        author_id: session.user.id,
        title,
        body,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, { tribeId }) => {
      qc.invalidateQueries({ queryKey: ["village_threads", tribeId] });
    }
  });
}

/** Send a join-request OR invitation. If targetUserId is omitted, it's a self-join. */
export function useSendTribeRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ tribeId, targetUserId, message }: {
      tribeId: string;
      targetUserId?: string;
      message?: string;
    }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data: { session } } = await supa.auth.getSession();
      if (!session) throw new Error("Not signed in");

      const payload = {
        tribe_id: tribeId,
        user_id: targetUserId ?? session.user.id,
        initiated_by: session.user.id,
        message: message?.trim() || null,
      };
      const { data, error } = await (supa as any)
        .from("tribe_requests")
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tribe_requests", "pending"] });
      qc.invalidateQueries({ queryKey: ["tribes", "discover"] });
    }
  });
}

export function useAcceptTribeRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { error } = await (supa as any).rpc("accept_tribe_request", {
        p_request_id: requestId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tribe_requests", "pending"] });
      qc.invalidateQueries({ queryKey: ["tribes", "mine"] });
    }
  });
}

export function useDeclineTribeRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { error } = await (supa as any).rpc("decline_tribe_request", {
        p_request_id: requestId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tribe_requests", "pending"] });
    }
  });
}
