"use client";
// Settings for networks (join/leave, opt-ins) and blocking (migration 035).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { NetworkKind } from "@/lib/networks";

export type Membership = {
  network: NetworkKind;
  status: "onboarding" | "active" | "left" | "suspended";
  joinedAt: string | null;
  discoverableCrossNetwork: boolean;
  bridgeOptIn: boolean;
  revealMembership: boolean;
};

export type OptInKey = "discoverable_cross_network" | "bridge_opt_in" | "reveal_membership_to_other_network";

const MOCK_MEMBERSHIPS: Membership[] = [
  { network: "lived_experience", status: "active", joinedAt: "2026-01-10T00:00:00Z", discoverableCrossNetwork: false, bridgeOptIn: false, revealMembership: false },
  { network: "carers", status: "active", joinedAt: "2026-11-30T00:00:00Z", discoverableCrossNetwork: false, bridgeOptIn: false, revealMembership: false },
];

/** All of the signed-in member's network memberships, including ones they've left. */
export function useMyMemberships() {
  return useQuery({
    queryKey: ["my_memberships"],
    queryFn: async (): Promise<Membership[]> => {
      const supa = getSupabaseBrowser();
      if (!supa) return MOCK_MEMBERSHIPS;
      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];
      const { data, error } = await (supa as any)
        .from("network_memberships")
        .select("network, status, onboarding_completed_at, discoverable_cross_network, bridge_opt_in, reveal_membership_to_other_network")
        .eq("user_id", session.user.id);
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        network: r.network,
        status: r.status,
        joinedAt: r.onboarding_completed_at,
        discoverableCrossNetwork: !!r.discoverable_cross_network,
        bridgeOptIn: !!r.bridge_opt_in,
        revealMembership: !!r.reveal_membership_to_other_network,
      }));
    },
  });
}

function useInvalidateNetworks() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["my_memberships"] });
    qc.invalidateQueries({ queryKey: ["my_networks"] });
  };
}

/** Turn one opt-in on or off for one network. */
export function useSetOptIn() {
  const invalidate = useInvalidateNetworks();
  return useMutation({
    mutationFn: async ({ network, key, value }: { network: NetworkKind; key: OptInKey; value: boolean }) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      const { data: { session } } = await supa.auth.getSession();
      if (!session) throw new Error("Please sign in again.");
      const { error } = await (supa as any)
        .from("network_memberships")
        .update({ [key]: value })
        .eq("user_id", session.user.id)
        .eq("network", network);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

/** Leave a network. The server refuses if it's the member's only network. */
export function useLeaveNetwork() {
  const qc = useQueryClient();
  const invalidate = useInvalidateNetworks();
  return useMutation({
    mutationFn: async (network: NetworkKind) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      const { error } = await (supa as any).rpc("leave_network", { p_network: network });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      // Their Tribes in that network are gone (032 trigger)
      qc.invalidateQueries({ queryKey: ["tribes"] });
    },
  });
}

export type BlockedMember = {
  id: string;
  alias: string;
  avatarUrl: string | null;
  avatarColor: string | null;
  blockedAt: string;
};

/** Everyone the signed-in member has blocked. */
export function useMyBlocks() {
  return useQuery({
    queryKey: ["my_blocks"],
    queryFn: async (): Promise<BlockedMember[]> => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];
      const { data, error } = await (supa as any).rpc("my_blocks");
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        id: r.blocked_id,
        alias: r.alias ?? "Former member",
        avatarUrl: r.avatar_url ?? null,
        avatarColor: r.avatar_color ?? null,
        blockedAt: r.blocked_at,
      }));
    },
  });
}

function useInvalidateAfterBlock() {
  const qc = useQueryClient();
  return () => {
    // Blocking changes who you can see, connect with and message
    for (const key of ["my_blocks", "profile", "profiles", "connections", "user_connections", "dm_threads", "shares_tribe"]) {
      qc.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useBlockUser() {
  const invalidate = useInvalidateAfterBlock();
  return useMutation({
    mutationFn: async (userId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      const { error } = await (supa as any).rpc("block_user", { p_user: userId });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useUnblockUser() {
  const invalidate = useInvalidateAfterBlock();
  return useMutation({
    mutationFn: async (userId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      const { error } = await (supa as any).rpc("unblock_user", { p_user: userId });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}
