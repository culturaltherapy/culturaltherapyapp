"use client";
// Carer Supporters (migration 047): moderators appoint carers who can then
// start carers co-production spaces. The database checks everything here.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type CarerSupporterRow = { id: string; alias: string | null; avatar_url: string | null; is_carer_supporter: boolean };

/** No query: the current Carer Supporters. With a query: carers whose username matches. */
export function useCarerSupporters(query: string, enabled = true) {
  const q = query.trim();
  return useQuery({
    queryKey: ["carer_supporters", q],
    enabled,
    queryFn: async (): Promise<CarerSupporterRow[]> => {
      const supa = getSupabaseBrowser() as any;
      if (!supa) return [];
      const { data, error } = await supa.rpc("mod_carer_supporters", { p_query: q || null });
      if (error) throw error;
      return (data ?? []) as CarerSupporterRow[];
    },
  });
}

export function useSetCarerSupporter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { userId: string; on: boolean }) => {
      const supa = getSupabaseBrowser() as any;
      if (!supa) return;
      const { error } = await supa.rpc("set_carer_supporter", { p_user: v.userId, p_on: v.on });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["carer_supporters"] });
      qc.invalidateQueries({ queryKey: ["profile", v.userId] });
    },
  });
}
