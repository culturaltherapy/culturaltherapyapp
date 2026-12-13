"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { NetworkKind } from "@/lib/networks";
import type { PromptMedia } from "@/lib/hooks/usePromptMedia";

export type PromptAnswer = {
  id: string;
  question: string;
  answer: string;
  visibility: string;
  network: NetworkKind;
  /** A voice note, picture or video answer (the answer text is then an optional caption) */
  media: PromptMedia | null;
};

/**
 * Prompt answers for a given user. Pass null to skip the query.
 *
 * Pass a network to get only that network's prompts. Lived experience and
 * carer prompts must never be mixed on screen or saved over each other
 * (the server only returns what the viewer may see, but a member in both
 * networks sees both sets of their own).
 */
export function useUserPrompts(userId: string | null | undefined, network?: NetworkKind) {
  return useQuery({
    queryKey: ["profile_prompts", userId, network ?? "all"],
    enabled: !!userId,
    queryFn: async (): Promise<PromptAnswer[]> => {
      const supa = getSupabaseBrowser();
      if (!supa || !userId) return [];

      let q = (supa as any)
        .from("profile_prompts")
        .select("id, question, answer, visibility, network, media_kind, media_path, media_mime, media_duration_s")
        .eq("user_id", userId);
      if (network) q = q.eq("network", network);
      const { data, error } = await q.order("prompt_id", { ascending: true });

      if (error) {
        console.error("useUserPrompts error:", error.message);
        return [];
      }
      return (data ?? []).map((p: any) => ({
        id: p.id,
        question: p.question ?? "Prompt",
        answer: p.answer ?? "",
        visibility: p.visibility ?? "tribe",
        network: (p.network ?? "lived_experience") as NetworkKind,
        media: p.media_path && p.media_kind
          ? { kind: p.media_kind, path: p.media_path, mime: p.media_mime ?? null, durationS: p.media_duration_s ?? null }
          : null,
      }));
    },
  });
}
