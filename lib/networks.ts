"use client";
// The two networks (migration 031) and which one a member is looking at.

import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type NetworkKind = "lived_experience" | "carers";

export const NETWORK_LABEL: Record<NetworkKind, string> = {
  lived_experience: "Lived Experience",
  carers: "Carers",
};

/** Home route for each network. */
export const NETWORK_HOME: Record<NetworkKind, string> = {
  lived_experience: "/home",
  carers: "/carers/home",
};

/** Does a space (Tribe, discussion room) belong to this network? Spaces from before networks count as lived experience. */
export function spaceInNetwork(networks: string[] | null | undefined, network: NetworkKind): boolean {
  return (networks && networks.length > 0 ? networks : ["lived_experience"]).includes(network);
}

/** The networks the signed-in member has joined. */
export function useMyNetworks() {
  return useQuery({
    queryKey: ["my_networks"],
    queryFn: async (): Promise<NetworkKind[]> => {
      const supa = getSupabaseBrowser();
      // Mock mode: show both, so every carers screen can be previewed.
      if (!supa) return ["lived_experience", "carers"];
      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];
      const { data, error } = await (supa as any)
        .from("network_memberships")
        .select("network")
        .eq("user_id", session.user.id)
        .eq("status", "active")
        .not("onboarding_completed_at", "is", null);
      if (error) {
        // Before migration 031 everyone is effectively lived experience.
        console.error("useMyNetworks error:", error.message);
        return ["lived_experience"];
      }
      const nets = (data ?? []).map((r: any) => r.network as NetworkKind);
      // Order matters for the switcher: lived experience first.
      return (["lived_experience", "carers"] as NetworkKind[]).filter((n) => nets.includes(n));
    },
    staleTime: 60_000,
  });
}

// Remembers which network a dual member was last looking at.
const useActiveNetworkStore = create<{ active: NetworkKind; setActive: (n: NetworkKind) => void }>()(
  persist(
    (set) => ({ active: "lived_experience", setActive: (active) => set({ active }) }),
    { name: "ct_active_network" }
  )
);

/**
 * The network the member is currently looking at. Single-network members
 * always see their own network; dual members choose with the switcher.
 */
export function useActiveNetwork(): {
  network: NetworkKind;
  networks: NetworkKind[];
  isDual: boolean;
  setNetwork: (n: NetworkKind) => void;
  loading: boolean;
} {
  const { data: networks = [], isLoading } = useMyNetworks();
  const { active, setActive } = useActiveNetworkStore();
  const network: NetworkKind =
    networks.length === 0 ? "lived_experience"
    : networks.includes(active) ? active
    : networks[0];
  return { network, networks, isDual: networks.length > 1, setNetwork: setActive, loading: isLoading };
}
