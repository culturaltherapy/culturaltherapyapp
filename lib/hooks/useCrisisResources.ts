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

type Line = { name: string; phone: string; url: string; hours: string };

/**
 * Every category for a country comes from one request, shared by the crisis
 * banner (on every page) and the carers home. The numbers rarely change, so
 * they're kept for an hour rather than fetched again on each page.
 */
export function useCrisisResources(countryCode: string, category: CrisisCategory = "crisis") {
  return useQuery({
    queryKey: ["crisis_resources", countryCode],
    queryFn: async (): Promise<any[] | null> => {
      const supa = getSupabaseBrowser();
      if (!supa) return null;
      const { data, error } = await (supa as any)
        .from("crisis_resources")
        .select("*")
        .eq("country_code", countryCode);
      if (error) return null;
      return data ?? [];
    },
    select: (rows): Line[] => {
      // The mock list only holds general crisis lines.
      const fallback: Line[] = category === "crisis"
        ? (mockResources[countryCode as keyof typeof mockResources] as Line[] | undefined) ?? []
        : [];
      const mine = (rows ?? []).filter((r: any) => (r.category ?? "crisis") === category);
      if (!mine.length) return fallback;
      return mine.map((r: any) => ({
        name: r.name,
        phone: r.phone ?? "",
        url: r.url ?? "#",
        hours: r.hours ?? ""
      }));
    },
    staleTime: 60 * 60_000
  });
}
