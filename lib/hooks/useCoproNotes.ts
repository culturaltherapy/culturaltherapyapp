"use client";
// Co-production phase 3 (migration 040): shared notes and their versions.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type CoproNote = {
  id: string;
  space_id: string;
  title: string;
  created_by: string;
  last_edited_by: string | null;
  created_at: string;
  updated_at: string;
  preview: string;
  editorAlias: string | null;
};

export type CoproNoteVersion = {
  id: string;
  note_id: string;
  content_html: string;
  label: string | null;
  created_at: string;
  alias: string;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

async function session() {
  const supa = getSupabaseBrowser();
  if (!supa) return { supa: null as any, uid: null as string | null };
  const { data: { session } } = await supa.auth.getSession();
  return { supa: supa as any, uid: session?.user?.id ?? null };
}

export function useCoproNotes(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_notes", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproNote[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_notes")
        .select("id, space_id, title, created_by, last_edited_by, created_at, updated_at, content_text, editor:profiles!copro_notes_last_edited_by_fkey(alias)")
        .eq("space_id", spaceId)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((n: any) => ({
        ...n,
        preview: (n.content_text ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
        editorAlias: one<any>(n.editor)?.alias ?? null,
      }));
    },
  });
}

export function useCreateCoproNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { spaceId: string; title: string }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { data, error } = await supa
        .from("copro_notes")
        .insert({ space_id: v.spaceId, title: v.title.trim() || "Untitled note", created_by: uid })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_notes", v.spaceId] }),
  });
}

export function useRenameCoproNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { spaceId: string; noteId: string; title: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_notes").update({ title: v.title.trim() || "Untitled note" }).eq("id", v.noteId);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_notes", v.spaceId] }),
  });
}

export function useDeleteCoproNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { spaceId: string; noteId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_notes").delete().eq("id", v.noteId);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_notes", v.spaceId] }),
  });
}

/** The saved Yjs state of a note, as base64 (null for a brand-new note). */
export async function loadCoproNoteState(noteId: string): Promise<string | null> {
  const { supa } = await session();
  if (!supa) return null;
  const { data, error } = await supa.rpc("get_copro_note_state", { p_note: noteId });
  if (error) throw error;
  return (data as string | null) || null;
}

export async function saveCoproNoteState(v: {
  noteId: string; state: string; html: string; text: string; mentions: { type: string; id: string }[];
}) {
  const { supa } = await session();
  if (!supa) return;
  const { error } = await supa.rpc("save_copro_note_state", {
    p_note: v.noteId, p_state: v.state, p_html: v.html, p_text: v.text, p_mentions: v.mentions,
  });
  if (error) throw error;
}

export function useCoproNoteVersions(noteId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["copro_note_versions", noteId],
    enabled: !!noteId && enabled,
    queryFn: async (): Promise<CoproNoteVersion[]> => {
      const { supa } = await session();
      if (!supa || !noteId) return [];
      const { data, error } = await supa
        .from("copro_note_versions")
        .select("id, note_id, content_html, label, created_at, profiles(alias)")
        .eq("note_id", noteId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []).map((v: any) => ({ ...v, alias: one<any>(v.profiles)?.alias ?? "Member" }));
    },
  });
}

export function useSaveNoteVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { noteId: string; label?: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.rpc("save_copro_note_version", { p_note: v.noteId, p_label: v.label ?? null });
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_note_versions", v.noteId] }),
  });
}
