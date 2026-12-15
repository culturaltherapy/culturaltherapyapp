"use client";
// Waves (migration 060): a friendly hello to members you're not connected
// with. The database enforces the rules (once per person, 20 a day, the
// recipient's setting, blocks, networks).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type WaveResult = "sent" | "mutual" | "already_waved" | "daily_limit" | "connected" | "not_allowed";

export type WaveState = {
  /** When I last waved at them */
  mineAt: string | null;
  /** When they last waved at me */
  theirsAt: string | null;
  /** We've waved at each other */
  mutual: boolean;
};

export function useWaveWith(otherId: string | null | undefined, me: string | null | undefined) {
  return useQuery({
    queryKey: ["waves", otherId],
    enabled: !!otherId && !!me,
    queryFn: async (): Promise<WaveState> => {
      const supa = getSupabaseBrowser();
      const empty = { mineAt: null, theirsAt: null, mutual: false };
      if (!supa || !otherId || !me) return empty;
      const { data } = await (supa as any)
        .from("waves")
        .select("sender_id, recipient_id, created_at, waved_back_at")
        .or(`and(sender_id.eq.${me},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${me})`);
      const mine = (data ?? []).find((w: any) => w.sender_id === me);
      const theirs = (data ?? []).find((w: any) => w.sender_id === otherId);
      return {
        mineAt: mine?.created_at ?? null,
        theirsAt: theirs?.created_at ?? null,
        mutual: !!(mine?.waved_back_at || theirs?.waved_back_at),
      };
    },
  });
}

export function useSendWave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (targetId: string): Promise<WaveResult> => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data, error } = await (supa as any).rpc("send_wave", { p_target: targetId });
      if (error) throw error;
      return data as WaveResult;
    },
    onSuccess: (_r, targetId) => {
      qc.invalidateQueries({ queryKey: ["waves", targetId] });
    },
  });
}
