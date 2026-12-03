"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type AppFlag =
  | "carers_network_enabled"
  | "bridges_enabled"
  | "cross_discovery_enabled"
  | "coproduction_enabled"
  | "coproduction_carers_enabled";

/**
 * Reads a feature switch from app_config (migration 031). Switches default to
 * off. With no Supabase configured (mock mode) they're on, so every screen
 * can be previewed locally.
 */
export function useAppFlag(key: AppFlag) {
  return useQuery({
    queryKey: ["app_flag", key],
    queryFn: async (): Promise<boolean> => {
      const supa = getSupabaseBrowser();
      if (!supa) return true;
      const { data, error } = await (supa as any)
        .from("app_config")
        .select("value")
        .eq("key", key)
        .maybeSingle();
      if (error || !data) return false;
      return data.value === true;
    },
    staleTime: 5 * 60_000,
  });
}
