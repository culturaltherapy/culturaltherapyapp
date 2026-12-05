"use client";
// Co-production phase 2 (migration 039): links between items, corroboration,
// and the consent-based decision log.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useCoproThreads, useCoproDocuments } from "@/lib/hooks/useCopro";
import { useCoproNotes } from "@/lib/hooks/useCoproNotes";

export type CoproItemType = "thread" | "reply" | "document" | "decision" | "note";

export type CoproLink = {
  id: string;
  space_id: string;
  from_type: CoproItemType;
  from_id: string;
  to_type: CoproItemType;
  to_id: string;
  anchor_page: number | null;
  anchor_quote: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  alias: string;
};

export type CorroborationKind = "lived_this_too" | "matches_my_practice" | "has_source" | "questions_this";

export const CORROBORATION_LABEL: Record<CorroborationKind, string> = {
  lived_this_too: "I've lived this too",
  matches_my_practice: "This matches my practice",
  has_source: "There's a source for this",
  questions_this: "I question this",
};

// Carers have cared through something rather than lived it themselves, so a
// carers-only space words the first kind differently. Same stored value.
export function corroborationLabel(kind: CorroborationKind, networks: readonly string[] = []) {
  if (kind === "lived_this_too" && !networks.includes("lived_experience")) return "I've been through this too";
  return CORROBORATION_LABEL[kind];
}

export type Corroboration = {
  id: string;
  space_id: string;
  item_type: CoproItemType;
  item_id: string;
  kind: CorroborationKind;
  note: string | null;
  source_document_id: string | null;
  anchor_page: number | null;
  anchor_quote: string | null;
  created_by: string;
  created_at: string;
  alias: string;
};

export type DecisionResponse = "agree" | "stand_aside" | "object";
export const RESPONSE_LABEL: Record<DecisionResponse, string> = {
  agree: "Agree",
  stand_aside: "Stand aside",
  object: "Object",
};

export type CoproDecision = {
  id: string;
  space_id: string;
  title: string;
  proposal: string;
  status: "open" | "agreed" | "not_agreed" | "withdrawn";
  closes_at: string | null;
  outcome_note: string | null;
  created_by: string;
  decided_at: string | null;
  created_at: string;
  alias: string;
  responses: { id: string; user_id: string; response: DecisionResponse; reason: string | null; alias: string; updated_at: string }[];
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

async function session() {
  const supa = getSupabaseBrowser();
  if (!supa) return { supa: null as any, uid: null as string | null };
  const { data: { session } } = await supa.auth.getSession();
  return { supa: supa as any, uid: session?.user?.id ?? null };
}

// ── Links ──────────────────────────────────────────────────────────────────

export function useCoproLinks(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_links", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproLink[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_links")
        .select("*, profiles(alias)")
        .eq("space_id", spaceId)
        .order("created_at");
      if (error) throw error;
      return (data ?? []).map((l: any) => ({ ...l, alias: one<any>(l.profiles)?.alias ?? "Member" }));
    },
  });
}

export function useAddCoproLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      spaceId: string; fromType: CoproItemType; fromId: string; toType: CoproItemType; toId: string;
      page?: number | null; quote?: string; note?: string;
    }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { error } = await supa.from("copro_links").insert({
        space_id: v.spaceId, from_type: v.fromType, from_id: v.fromId, to_type: v.toType, to_id: v.toId,
        anchor_page: v.page || null, anchor_quote: v.quote?.trim() || null, note: v.note?.trim() || null,
        created_by: uid,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_links", v.spaceId] }),
  });
}

export function useDeleteCoproLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; spaceId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_links").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_links", v.spaceId] }),
  });
}

// ── Corroboration ──────────────────────────────────────────────────────────

export function useCorroborations(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_corroborations", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<Corroboration[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_corroborations")
        .select("*, profiles(alias)")
        .eq("space_id", spaceId)
        .order("created_at");
      if (error) throw error;
      return (data ?? []).map((c: any) => ({ ...c, alias: one<any>(c.profiles)?.alias ?? "Member" }));
    },
  });
}

export function useAddCorroboration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      spaceId: string; itemType: CoproItemType; itemId: string; kind: CorroborationKind;
      note?: string; sourceDocumentId?: string | null; page?: number | null; quote?: string;
    }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { error } = await supa.from("copro_corroborations").insert({
        space_id: v.spaceId, item_type: v.itemType, item_id: v.itemId, kind: v.kind,
        note: v.note?.trim() || null, source_document_id: v.sourceDocumentId || null,
        anchor_page: v.page || null, anchor_quote: v.quote?.trim() || null, created_by: uid,
      });
      if (error) {
        if ((error as any).code === "23505") throw new Error("You've already added that.");
        throw error;
      }
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_corroborations", v.spaceId] }),
  });
}

export function useDeleteCorroboration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; spaceId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_corroborations").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_corroborations", v.spaceId] }),
  });
}

// ── Decisions ──────────────────────────────────────────────────────────────

export function useCoproDecisions(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_decisions", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproDecision[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_decisions")
        .select("id, space_id, title, proposal, status, closes_at, outcome_note, created_by, decided_at, created_at, profiles!copro_decisions_created_by_fkey(alias), copro_decision_responses(id, user_id, response, reason, updated_at, profiles(alias))")
        .eq("space_id", spaceId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((d: any) => ({
        ...d,
        alias: one<any>(d.profiles)?.alias ?? "Member",
        responses: (d.copro_decision_responses ?? []).map((r: any) => ({ ...r, alias: one<any>(r.profiles)?.alias ?? "Member" })),
      }));
    },
  });
}

function useInvalidateDecisions() {
  const qc = useQueryClient();
  return (spaceId: string) => qc.invalidateQueries({ queryKey: ["copro_decisions", spaceId] });
}

export function useProposeDecision() {
  const invalidate = useInvalidateDecisions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; title: string; proposal: string; closesAt?: string | null }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { data, error } = await supa.from("copro_decisions").insert({
        space_id: v.spaceId, title: v.title.trim(), proposal: v.proposal.trim(),
        closes_at: v.closesAt || null, created_by: uid,
      }).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useRespondDecision() {
  const invalidate = useInvalidateDecisions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; decisionId: string; response: DecisionResponse; reason?: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.rpc("respond_copro_decision", { p_decision: v.decisionId, p_response: v.response, p_reason: v.reason ?? null });
      if (error) {
        if ((error as any).code === "23514") throw new Error("Please say why you object, so the group can respond.");
        throw error;
      }
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useWithdrawResponse() {
  const invalidate = useInvalidateDecisions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; decisionId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.rpc("withdraw_copro_response", { p_decision: v.decisionId });
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useCloseDecision() {
  const invalidate = useInvalidateDecisions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; decisionId: string; status: "agreed" | "not_agreed" | "withdrawn"; note?: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.rpc("close_copro_decision", { p_decision: v.decisionId, p_status: v.status, p_note: v.note ?? null });
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useDeleteDecision() {
  const invalidate = useInvalidateDecisions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; decisionId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_decisions").delete().eq("id", v.decisionId);
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

// ── Item index (titles for linking and showing links) ──────────────────────

export type CoproItemRef = { type: CoproItemType; id: string; title: string; mime?: string };

/** Everything in a space that can be linked to, with a title for each. */
export function useCoproItemIndex(spaceId: string | undefined) {
  const { data: threads = [] } = useCoproThreads(spaceId);
  const { data: docs = [] } = useCoproDocuments(spaceId);
  const { data: decisions = [] } = useCoproDecisions(spaceId);
  const { data: notes = [] } = useCoproNotes(spaceId);
  const items: CoproItemRef[] = [
    ...docs.map((d) => ({ type: "document" as const, id: d.id, title: d.title, mime: d.versions[0]?.mime })),
    ...threads.map((t) => ({ type: "thread" as const, id: t.id, title: t.title })),
    ...decisions.map((d) => ({ type: "decision" as const, id: d.id, title: d.title })),
    ...notes.map((n) => ({ type: "note" as const, id: n.id, title: n.title })),
  ];
  const byKey = new Map(items.map((i) => [`${i.type}:${i.id}`, i]));
  return { items, get: (type: CoproItemType, id: string) => byKey.get(`${type}:${id}`) };
}

export const ITEM_TYPE_LABEL: Record<CoproItemType, string> = {
  thread: "Discussion",
  reply: "Reply",
  document: "Document",
  decision: "Decision",
  note: "Note",
};

/** Which tab an item opens in. */
export const ITEM_TAB: Record<CoproItemType, "discussions" | "documents" | "decisions" | "notes"> = {
  thread: "discussions",
  reply: "discussions",
  document: "documents",
  decision: "decisions",
  note: "notes",
};
