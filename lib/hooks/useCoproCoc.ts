"use client";
// Has the member agreed to the co-production code of conduct in force?
// The database enforces it (migration 042); this only decides what to show.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { COPRO_COC_VERSION } from "@/lib/copro/coc";
import type { NetworkKind } from "@/lib/networks";

export function useCoproCocAccepted(network: NetworkKind, enabled = true) {
  const version = COPRO_COC_VERSION[network];
  return useQuery({
    queryKey: ["copro_coc", network, version],
    enabled,
    queryFn: async () => {
      if (!version) return true; // no code of conduct for this network yet
      const supa = getSupabaseBrowser() as any;
      if (!supa) return true; // mock mode
      const { data: { session } } = await supa.auth.getSession();
      const uid = session?.user?.id;
      if (!uid) return false;
      const { data, error } = await supa
        .from("copro_coc_acceptances")
        .select("id")
        .eq("user_id", uid)
        .eq("network", network)
        .eq("version", version)
        .limit(1);
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  });
}

export function useAcceptCoproCoc(network: NetworkKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clauses: string[]) => {
      const supa = getSupabaseBrowser() as any;
      if (!supa) return;
      const { error } = await supa.rpc("accept_copro_coc", {
        p_network: network,
        p_version: COPRO_COC_VERSION[network],
        p_clauses: clauses,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["copro_coc", network] }),
  });
}
