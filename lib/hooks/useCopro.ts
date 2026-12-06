"use client";
// Co-production spaces (migration 038): spaces, members, requests,
// discussions and documents. All access is enforced by the database; these
// hooks only shape data for the screens.

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { tusUpload } from "@/lib/hooks/useProfileMedia";
import type { NetworkKind } from "@/lib/networks";

export type CoproRole = "facilitator" | "contributor" | "observer";

export type CoproSpace = {
  id: string;
  title: string;
  purpose: string | null;
  networks: NetworkKind[];
  visibility: "listed" | "unlisted";
  join_mode: "request" | "invite";
  created_by: string;
  archived_at: string | null;
  created_at: string;
  myRole: CoproRole | null;
  memberCount: number;
  myPendingRequestId: string | null;
  myInvitationId: string | null;
};

export type CoproMember = {
  user_id: string;
  role: CoproRole;
  joined_at: string;
  alias: string;
  avatar_url: string | null;
};

export type CoproRequest = {
  id: string;
  space_id: string;
  user_id: string;
  initiated_by: string;
  role: CoproRole;
  message: string | null;
  created_at: string;
  alias: string;
  avatar_url: string | null;
};

export type CoproThread = {
  id: string;
  space_id: string;
  author_id: string;
  title: string;
  body: string | null;
  created_at: string;
  last_activity_at: string;
  alias: string;
  avatar_url: string | null;
  replyCount: number;
};

export type CoproReply = {
  id: string;
  thread_id: string;
  author_id: string;
  body: string;
  created_at: string;
  alias: string;
  avatar_url: string | null;
};

export type CoproDocument = {
  id: string;
  space_id: string;
  title: string;
  description: string | null;
  current_version: number;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
  alias: string;
  versions: CoproDocumentVersion[];
};

export type CoproDocumentVersion = {
  id: string;
  version: number;
  storage_path: string;
  file_name: string;
  mime: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
};

/** File types the private bucket accepts (matches migration 038). */
export const COPRO_DOC_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  txt: "text/plain",
  md: "text/markdown",
};
export const COPRO_DOC_MAX_BYTES = 50 * 1024 * 1024;
export const COPRO_DOC_ACCEPT = ".pdf,.docx,.jpg,.jpeg,.png,.webp,.txt,.md";

export function coproMimeFor(file: { name: string; type: string }): string | null {
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const byExt = COPRO_DOC_TYPES[ext];
  if (byExt) return byExt;
  return Object.values(COPRO_DOC_TYPES).includes(file.type) ? file.type : null;
}

async function session() {
  const supa = getSupabaseBrowser();
  if (!supa) return { supa: null as any, uid: null as string | null, token: null as string | null };
  const { data: { session } } = await supa.auth.getSession();
  return { supa: supa as any, uid: session?.user?.id ?? null, token: session?.access_token ?? null };
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

// ── Permissions ────────────────────────────────────────────────────────────

/** Can the signed-in member start a space in this network? (peer supporters and moderators) */
export function useCanStartCoproSpace(network: NetworkKind) {
  return useQuery({
    queryKey: ["copro_can_start", network],
    queryFn: async () => {
      const { supa, uid } = await session();
      if (!supa) return true; // mock mode
      if (!uid) return false;
      const { data, error } = await supa.rpc("can_start_copro_space", { p_uid: uid, p_network: network });
      if (error) return false;
      return !!data;
    },
  });
}

// ── Spaces ─────────────────────────────────────────────────────────────────

/** Every space the member can see in this network: theirs, invitations, and listed ones. */
export function useCoproSpaces(network: NetworkKind) {
  return useQuery({
    queryKey: ["copro_spaces", network],
    queryFn: async (): Promise<CoproSpace[]> => {
      const { supa, uid } = await session();
      if (!supa || !uid) return [];
      const { data, error } = await supa
        .from("copro_spaces")
        .select("id, title, purpose, networks, visibility, join_mode, created_by, archived_at, created_at, copro_members(user_id, role)")
        .contains("networks", [network])
        .eq("is_hidden", false)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const { data: reqs } = await supa
        .from("copro_requests")
        .select("id, space_id, initiated_by")
        .eq("user_id", uid)
        .eq("status", "pending");
      return (data ?? []).map((s: any) => {
        const members: any[] = s.copro_members ?? [];
        const mine = members.find((m) => m.user_id === uid);
        const req = (reqs ?? []).find((r: any) => r.space_id === s.id);
        return {
          ...s,
          myRole: mine?.role ?? null,
          memberCount: members.length,
          myPendingRequestId: req && req.initiated_by === uid ? req.id : null,
          myInvitationId: req && req.initiated_by !== uid ? req.id : null,
        } as CoproSpace;
      });
    },
  });
}

export function useCoproSpace(id: string | undefined) {
  return useQuery({
    queryKey: ["copro_space", id],
    enabled: !!id,
    queryFn: async (): Promise<CoproSpace | null> => {
      const { supa, uid } = await session();
      if (!supa || !uid || !id) return null;
      const { data, error } = await supa
        .from("copro_spaces")
        .select("id, title, purpose, networks, visibility, join_mode, created_by, archived_at, created_at, copro_members(user_id, role)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const members: any[] = data.copro_members ?? [];
      const { data: reqs } = await supa
        .from("copro_requests")
        .select("id, initiated_by")
        .eq("space_id", id).eq("user_id", uid).eq("status", "pending");
      const req = (reqs ?? [])[0];
      return {
        ...data,
        myRole: members.find((m) => m.user_id === uid)?.role ?? null,
        memberCount: members.length,
        myPendingRequestId: req && req.initiated_by === uid ? req.id : null,
        myInvitationId: req && req.initiated_by !== uid ? req.id : null,
      } as CoproSpace;
    },
  });
}

function useInvalidateSpaces() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["copro_spaces"] });
    qc.invalidateQueries({ queryKey: ["copro_space"] });
    qc.invalidateQueries({ queryKey: ["copro_members"] });
    qc.invalidateQueries({ queryKey: ["copro_requests"] });
  };
}

export function useCreateCoproSpace() {
  const invalidate = useInvalidateSpaces();
  return useMutation({
    mutationFn: async (v: {
      title: string; purpose: string; network: NetworkKind;
      visibility: "listed" | "unlisted"; joinMode: "request" | "invite";
    }): Promise<string> => {
      const { supa } = await session();
      if (!supa) throw new Error("Co-production needs a connection to the app's database.");
      const { data, error } = await supa.rpc("create_copro_space", {
        p_title: v.title, p_purpose: v.purpose, p_network: v.network,
        p_visibility: v.visibility, p_join_mode: v.joinMode,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateCoproSpace() {
  const invalidate = useInvalidateSpaces();
  return useMutation({
    mutationFn: async (v: { id: string; patch: Partial<Pick<CoproSpace, "title" | "purpose" | "visibility" | "join_mode">> & { archived_at?: string | null } }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_spaces").update(v.patch).eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

// ── Members and requests ───────────────────────────────────────────────────

export function useCoproMembers(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_members", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproMember[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_members")
        .select("user_id, role, joined_at, profiles(alias, avatar_url)")
        .eq("space_id", spaceId)
        .order("joined_at");
      if (error) throw error;
      const order: Record<string, number> = { facilitator: 0, contributor: 1, observer: 2 };
      return (data ?? [])
        .map((m: any) => ({
          user_id: m.user_id, role: m.role, joined_at: m.joined_at,
          alias: one<any>(m.profiles)?.alias ?? "Member",
          avatar_url: one<any>(m.profiles)?.avatar_url ?? null,
        }))
        .sort((a: CoproMember, b: CoproMember) => order[a.role] - order[b.role]);
    },
  });
}

/** Pending join requests and invitations for a space (facilitators see them all). */
export function useCoproRequests(spaceId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["copro_requests", spaceId],
    enabled: !!spaceId && enabled,
    queryFn: async (): Promise<CoproRequest[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_requests")
        .select("id, space_id, user_id, initiated_by, role, message, created_at, profiles!copro_requests_user_id_fkey(alias, avatar_url)")
        .eq("space_id", spaceId)
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        ...r,
        alias: one<any>(r.profiles)?.alias ?? "Member",
        avatar_url: one<any>(r.profiles)?.avatar_url ?? null,
      }));
    },
  });
}

function rpcMutation<V>(fn: (supa: any, v: V) => Promise<{ error: any }>) {
  return () => {
    const invalidate = useInvalidateSpaces();
    return useMutation({
      mutationFn: async (v: V) => {
        const { supa } = await session();
        if (!supa) return;
        const { error } = await fn(supa, v);
        if (error) throw error;
      },
      onSuccess: invalidate,
    });
  };
}

export const useRequestCoproSpace = rpcMutation<{ spaceId: string; message?: string }>(
  (s, v) => s.rpc("request_copro_space", { p_space: v.spaceId, p_message: v.message ?? null }));
export const useInviteToCoproSpace = rpcMutation<{ spaceId: string; userId: string; role: CoproRole }>(
  (s, v) => s.rpc("invite_to_copro_space", { p_space: v.spaceId, p_user: v.userId, p_role: v.role }));
export const useRespondCoproRequest = rpcMutation<{ requestId: string; accept: boolean }>(
  (s, v) => s.rpc("respond_copro_request", { p_request: v.requestId, p_accept: v.accept }));
export const useCancelCoproRequest = rpcMutation<{ requestId: string }>(
  (s, v) => s.rpc("cancel_copro_request", { p_request: v.requestId }));
export const useSetCoproRole = rpcMutation<{ spaceId: string; userId: string; role: CoproRole }>(
  (s, v) => s.rpc("set_copro_member_role", { p_space: v.spaceId, p_user: v.userId, p_role: v.role }));
export const useRemoveCoproMember = rpcMutation<{ spaceId: string; userId: string }>(
  (s, v) => s.rpc("remove_copro_member", { p_space: v.spaceId, p_user: v.userId }));

// ── Discussions ────────────────────────────────────────────────────────────

/** Re-fetch a query whenever rows change in a table (Supabase Realtime). */
function useLiveRefetch(channel: string, table: string, filter: string | null, queryKey: unknown[]) {
  const qc = useQueryClient();
  // Several parts of a page can watch the same table at once (e.g. the note
  // editor and its Links panel). Supabase reuses a channel with the same name,
  // and adding listeners to one that's already running throws, so give every
  // watcher its own channel name.
  const instance = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  React.useEffect(() => {
    const supa = getSupabaseBrowser();
    if (!supa || !filter) return;
    const ch = (supa as any)
      .channel(`${channel}_${instance}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter }, () => {
        qc.invalidateQueries({ queryKey });
      })
      .subscribe();
    return () => { (supa as any).removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, table, filter, instance]);
}

export function useCoproThreads(spaceId: string | undefined) {
  useLiveRefetch(`copro_threads_${spaceId}`, "copro_threads", spaceId ? `space_id=eq.${spaceId}` : null, ["copro_threads", spaceId]);
  return useQuery({
    queryKey: ["copro_threads", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproThread[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_threads")
        .select("id, space_id, author_id, title, body, created_at, last_activity_at, profiles(alias, avatar_url), copro_replies(count)")
        .eq("space_id", spaceId)
        .order("last_activity_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((t: any) => ({
        ...t,
        alias: one<any>(t.profiles)?.alias ?? "Member",
        avatar_url: one<any>(t.profiles)?.avatar_url ?? null,
        replyCount: one<any>(t.copro_replies)?.count ?? 0,
      }));
    },
  });
}

export function useCoproReplies(threadId: string | undefined) {
  useLiveRefetch(`copro_replies_${threadId}`, "copro_replies", threadId ? `thread_id=eq.${threadId}` : null, ["copro_replies", threadId]);
  return useQuery({
    queryKey: ["copro_replies", threadId],
    enabled: !!threadId,
    queryFn: async (): Promise<CoproReply[]> => {
      const { supa } = await session();
      if (!supa || !threadId) return [];
      const { data, error } = await supa
        .from("copro_replies")
        .select("id, thread_id, author_id, body, created_at, profiles(alias, avatar_url)")
        .eq("thread_id", threadId)
        .order("created_at");
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        ...r,
        alias: one<any>(r.profiles)?.alias ?? "Member",
        avatar_url: one<any>(r.profiles)?.avatar_url ?? null,
      }));
    },
  });
}

export function usePostCoproThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { spaceId: string; title: string; body: string }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { error } = await supa.from("copro_threads").insert({
        space_id: v.spaceId, author_id: uid, title: v.title.trim(), body: v.body.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_threads", v.spaceId] }),
  });
}

export function usePostCoproReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { threadId: string; spaceId: string; body: string }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { error } = await supa.from("copro_replies").insert({ thread_id: v.threadId, author_id: uid, body: v.body.trim() });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["copro_replies", v.threadId] });
      qc.invalidateQueries({ queryKey: ["copro_threads", v.spaceId] });
    },
  });
}

export function useDeleteCoproThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; spaceId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_threads").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_threads", v.spaceId] }),
  });
}

/** The author, or a facilitator of the space, can delete a reply (RLS: copro_replies_delete). */
export function useDeleteCoproReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; threadId: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_replies").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_replies", v.threadId] }),
  });
}

// ── Documents ──────────────────────────────────────────────────────────────

export function useCoproDocuments(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_documents", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<CoproDocument[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_documents")
        .select("id, space_id, title, description, current_version, uploaded_by, created_at, updated_at, profiles(alias), copro_document_versions(id, version, storage_path, file_name, mime, size_bytes, uploaded_by, created_at)")
        .eq("space_id", spaceId)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((d: any) => ({
        ...d,
        alias: one<any>(d.profiles)?.alias ?? "Member",
        versions: [...(d.copro_document_versions ?? [])].sort((a: any, b: any) => b.version - a.version),
      }));
    },
  });
}

function safeName(name: string) {
  return name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
}

/** Uploads a new document, or a new version of an existing one, to the private bucket. */
export function useUploadCoproDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      spaceId: string; file: File; title?: string; description?: string;
      documentId?: string; currentVersion?: number; onProgress?: (pct: number) => void;
    }) => {
      const { supa, uid, token } = await session();
      if (!supa || !uid || !token) throw new Error("Please sign in again.");
      const mime = coproMimeFor(v.file);
      if (!mime) throw new Error("That file type isn't supported. Use PDF, Word (.docx), an image, or a text file.");
      if (v.file.size > COPRO_DOC_MAX_BYTES) throw new Error("Files can be up to 50 MB.");

      let documentId = v.documentId;
      let version = (v.currentVersion ?? 0) + 1;
      if (!documentId) {
        const { data, error } = await supa
          .from("copro_documents")
          .insert({
            space_id: v.spaceId, uploaded_by: uid,
            title: (v.title || v.file.name).trim().slice(0, 140),
            description: v.description?.trim() || null,
          })
          .select("id")
          .single();
        if (error) throw error;
        documentId = data.id as string;
        version = 1;
      }

      const path = `${v.spaceId}/${documentId}/${version}-${safeName(v.file.name)}`;
      try {
        await tusUpload(v.file, path, token, v.onProgress, "copro-docs", mime);
      } catch (e) {
        // Don't leave an empty document behind if the very first upload failed
        if (!v.documentId) await supa.from("copro_documents").delete().eq("id", documentId);
        throw e;
      }

      const { error: verErr } = await supa.from("copro_document_versions").insert({
        document_id: documentId, version, storage_path: path, file_name: v.file.name,
        mime, size_bytes: v.file.size, uploaded_by: uid,
      });
      if (verErr) throw verErr;
      if (v.documentId) {
        const { error } = await supa.from("copro_documents").update({ current_version: version }).eq("id", documentId);
        if (error) throw error;
      }
      return documentId;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_documents", v.spaceId] }),
  });
}

export function useDeleteCoproDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { doc: CoproDocument }) => {
      const { supa } = await session();
      if (!supa) return;
      const paths = v.doc.versions.map((x) => x.storage_path);
      if (paths.length) await supa.storage.from("copro-docs").remove(paths);
      const { error } = await supa.from("copro_documents").delete().eq("id", v.doc.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["copro_documents", v.doc.space_id] }),
  });
}

/** A short-lived private link to a document file (members only; expires in 10 minutes). */
export async function coproSignedUrl(path: string, download = false): Promise<string> {
  const { supa } = await session();
  if (!supa) throw new Error("Not connected.");
  const { data, error } = await supa.storage
    .from("copro-docs")
    .createSignedUrl(path, 600, download ? { download: true } : undefined);
  if (error) throw error;
  return data.signedUrl as string;
}
