"use client";
// Members suggest discussion rooms; moderators approve or decline
// (migration 048). The database checks who can do what.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { NetworkKind } from "@/lib/networks";

export type RoomSuggestion = {
  id: string;
  network: NetworkKind;
  title: string;
  blurb: string | null;
  reason: string;
  is_chat: boolean;
  suggested_by: string;
  status: "pending" | "approved" | "declined";
  review_note: string | null;
  reviewed_at: string | null;
  room_id: string | null;
  created_at: string;
  author?: { alias: string | null; avatar_url: string | null } | null;
};

async function client() {
  const supa = getSupabaseBrowser() as any;
  if (!supa) return { supa: null, uid: null };
  const { data: { session } } = await supa.auth.getSession();
  return { supa, uid: session?.user?.id ?? null };
}

/** The signed-in member's own suggestions, newest first. */
export function useMyRoomSuggestions() {
  return useQuery({
    queryKey: ["room_suggestions", "mine"],
    queryFn: async (): Promise<RoomSuggestion[]> => {
      const { supa, uid } = await client();
      if (!supa || !uid) return [];
      const { data, error } = await supa.from("discussion_room_suggestions")
        .select("*").eq("suggested_by", uid).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Moderators: suggestions waiting for review, oldest first, with who suggested them. */
export function usePendingRoomSuggestions(enabled = true) {
  return useQuery({
    queryKey: ["room_suggestions", "pending"],
    enabled,
    queryFn: async (): Promise<RoomSuggestion[]> => {
      const { supa } = await client();
      if (!supa) return [];
      const { data, error } = await supa.from("discussion_room_suggestions")
        .select("*").eq("status", "pending").order("created_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as RoomSuggestion[];
      const ids = Array.from(new Set(rows.map((r) => r.suggested_by)));
      if (!ids.length) return rows;
      const { data: people } = await supa.from("profiles").select("id, alias, avatar_url").in("id", ids);
      const byId = new Map<string, any>((people ?? []).map((p: any) => [p.id, p]));
      return rows.map((r) => ({ ...r, author: byId.get(r.suggested_by) ?? null }));
    },
  });
}

export function useSuggestRoom() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { network: NetworkKind; title: string; blurb: string; reason: string; isChat: boolean }) => {
      const { supa } = await client();
      if (!supa) throw new Error("Not configured");
      const { data, error } = await supa.rpc("suggest_discussion_room", {
        p_network: v.network, p_title: v.title, p_blurb: v.blurb || null, p_reason: v.reason, p_is_chat: v.isChat,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["room_suggestions"] }),
  });
}

export function useReviewRoomSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; note?: string; title?: string; blurb?: string; isChat?: boolean }) => {
      const { supa } = await client();
      if (!supa) throw new Error("Not configured");
      const { error } = await supa.rpc("review_room_suggestion", {
        p_id: v.id, p_approve: v.approve, p_note: v.note || null,
        p_title: v.title || null, p_blurb: v.blurb || null, p_is_chat: v.isChat ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["room_suggestions"] });
      qc.invalidateQueries({ queryKey: ["discussion_rooms"] });
    },
  });
}

/** Moderators: the most recently reviewed suggestions, newest first. */
export function useReviewedRoomSuggestions(enabled = true) {
  return useQuery({
    queryKey: ["room_suggestions", "reviewed"],
    enabled,
    queryFn: async (): Promise<RoomSuggestion[]> => {
      const { supa } = await client();
      if (!supa) return [];
      const { data, error } = await supa.from("discussion_room_suggestions")
        .select("*").neq("status", "pending").order("reviewed_at", { ascending: false }).limit(20);
      if (error) throw error;
      const rows = (data ?? []) as RoomSuggestion[];
      const ids = Array.from(new Set(rows.map((r) => r.suggested_by)));
      if (!ids.length) return rows;
      const { data: people } = await supa.from("profiles").select("id, alias, avatar_url").in("id", ids);
      const byId = new Map<string, any>((people ?? []).map((p: any) => [p.id, p]));
      return rows.map((r) => ({ ...r, author: byId.get(r.suggested_by) ?? null }));
    },
  });
}

/** Members withdraw their own waiting suggestion; moderators delete any (migration 049). */
export function useDeleteRoomSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { supa } = await client();
      if (!supa) throw new Error("Not configured");
      const { error } = await supa.rpc("delete_room_suggestion", { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["room_suggestions"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
