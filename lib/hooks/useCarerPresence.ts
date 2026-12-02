"use client";
// A member's carer details (presence_carers, migration 031). The database
// only returns them to the owner, moderators and carers-network members.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { CaringDuration, CaringStatus, Relationship } from "@/lib/carers/content";

export type CarerPresence = {
  status: CaringStatus;
  relationship: Relationship;
  duration: CaringDuration | null;
  tags: string[];
};

const MOCK: CarerPresence = {
  status: "current",
  relationship: "adult_child",
  duration: "1_5",
  tags: ["being_heard_by_professionals", "stigma_family_church"],
};

export function useCarerPresence(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["presence_carers", userId],
    enabled: !!userId,
    queryFn: async (): Promise<CarerPresence | null> => {
      const supa = getSupabaseBrowser();
      if (!supa) return MOCK;
      const { data, error } = await (supa as any)
        .from("presence_carers")
        .select("caring_status, relationship, caring_duration, carer_tags")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        console.error("useCarerPresence error:", error.message);
        return null;
      }
      if (!data) return null;
      return {
        status: data.caring_status,
        relationship: data.relationship,
        duration: data.caring_duration ?? null,
        tags: data.carer_tags ?? [],
      };
    },
  });
}

/** Saves the signed-in member's own carer details. */
export function useSaveCarerPresence(userId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: CarerPresence) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      if (!userId) throw new Error("Please sign in again.");
      const { error } = await (supa as any)
        .from("presence_carers")
        .update({
          caring_status: p.status,
          relationship: p.relationship,
          caring_duration: p.duration,
          carer_tags: p.tags,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["presence_carers", userId] }),
  });
}
