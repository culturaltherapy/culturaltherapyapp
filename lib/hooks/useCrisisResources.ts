"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { crisisResources as mockResources } from "@/lib/mock-data";

/**
 * crisis           general crisis lines (the default)
 * carer_support    support for carers themselves
 * cared_for_crisis what to do when the person you care for is in crisis
 */
export type CrisisCategory = "crisis" | "carer_support" | "cared_for_crisis";

export function useCrisisResources(countryCode: string, category: CrisisCategory = "crisis") {
  return useQuery({
    queryKey: ["crisis_resources", countryCode, category],
    queryFn: async () => {
      // The mock list only holds general crisis lines.
      const fallback = category === "crisis"
        ? mockResources[countryCode as keyof typeof mockResources] ?? []
        : [];

      const supa = getSupabaseBrowser();
      if (!supa) return fallback;

      const { data, error } = await (supa as any)
        .from("crisis_resources")
        .select("*")
        .eq("country_code", countryCode)
        .eq("category", category);

      if (error || !data?.length) return fallback;
      return (data as any[]).map((r) => ({
        name: r.name,
        phone: r.phone ?? "",
        url: r.url ?? "#",
        hours: r.hours ?? ""
      }));
    },
    staleTime: 5 * 60_000
  });
}
