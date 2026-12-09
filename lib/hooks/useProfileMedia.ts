"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload as TusUpload } from "tus-js-client";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { NetworkKind } from "@/lib/networks";

export const MAX_MEDIA_ITEMS = 20;
/** Per-file upload cap. Matches the profile-media bucket file_size_limit. */
export const MAX_FILE_BYTES = 500 * 1024 * 1024; // 500 MB

const TUS_CHUNK_SIZE = 6 * 1024 * 1024; // Supabase requires exactly 6 MB chunks
const SUPABASE_URL =
  (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_SUPABASE_URL) || "";

/** Robust kind detection — file.type is empty for some files, so fall back
 *  to the extension. */
export function inferMediaKind(file: { type: string; name: string }): "image" | "video" {
  if (file.type?.startsWith("video/")) return "video";
  if (file.type?.startsWith("image/")) return "image";
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (["mp4", "mov", "webm", "mkv", "m4v", "avi", "ogg", "ogv"].includes(ext)) return "video";
  if (["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "bmp"].includes(ext)) return "image";
  return "image";
}

/** Pair to inferMediaKind: ensure a proper content-type for Supabase Storage
 *  even when the browser handed us "" or "application/octet-stream". */
export function inferContentType(file: { type: string; name: string }): string {
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const map: Record<string, string> = {
    mp4: "video/mp4",
    m4v: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    mkv: "video/x-matroska",
    ogv: "video/ogg",
    ogg: "video/ogg",
    avi: "video/x-msvideo",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    heic: "image/heic",
    heif: "image/heif",
  };
  return map[ext] || "application/octet-stream";
}

/**
 * Resumable upload via TUS protocol. Required for files > ~50 MB because
 * a single-shot supabase.storage.upload() will time out, has no progress,
 * and no resume on a flaky network. We use TUS for all uploads now so the
 * code path is consistent.
 */
export function tusUpload(
  file: File,
  path: string,
  accessToken: string,
  onProgress?: (pct: number) => void,
  bucket: string = "profile-media",
  contentType?: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new TusUpload(file, {
      endpoint: `${SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${accessToken}`,
        "x-upsert": "false",
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: TUS_CHUNK_SIZE,
      metadata: {
        bucketName: bucket,
        objectName: path,
        contentType: contentType ?? inferContentType(file),
        cacheControl: "3600",
      },
      onError: (err) => reject(err),
      onProgress: (uploaded, total) => {
        if (onProgress && total > 0) onProgress((uploaded / total) * 100);
      },
      onSuccess: () => resolve(),
    });
    upload.start();
  });
}

export type ProfileMedia = {
  id: string;
  owner_id: string;
  url: string;
  kind: "image" | "video";
  caption: string | null;
  sort_order: number;
  flagged: boolean;
  created_at: string;
  /** Who can see it (migration 050), same choices as wall posts. */
  visibility?: MediaVisibility;
  /** Shown on the Community Wall (Public only). */
  on_community_wall?: boolean;
  wall_shared_at?: string | null;
  network?: NetworkKind;
};

export type MediaVisibility = "public" | "tribe" | "private";

export type WallMedia = ProfileMedia & {
  owner: { alias: string | null; avatar_url: string | null } | null;
};

export function useProfileMedia(ownerId: string | null | undefined) {
  return useQuery({
    queryKey: ["profile_media", ownerId],
    enabled: !!ownerId,
    queryFn: async (): Promise<ProfileMedia[]> => {
      const supa = getSupabaseBrowser();
      if (!supa || !ownerId) return [];

      const { data, error } = await (supa as any)
        .from("profile_media")
        .select("*")
        .eq("owner_id", ownerId)
        .eq("flagged", false)
        .order("sort_order", { ascending: true });

      if (error) {
        console.error("useProfileMedia error:", error.message);
        return [];
      }
      return (data ?? []) as ProfileMedia[];
    },
  });
}

export function useUploadMedia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (opts: {
      file: File;
      caption?: string;
      onProgress?: (pct: number) => void;
      /** Which network it's shared in (the one the member is looking at). */
      network?: NetworkKind;
      visibility?: MediaVisibility;
      onWall?: boolean;
    }) => {
      const { file, caption, onProgress } = opts;
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data: { session } } = await supa.auth.getSession();
      if (!session) throw new Error("Not signed in");

      if (file.size > MAX_FILE_BYTES) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        throw new Error(`That file is ${mb} MB — the limit is 500 MB.`);
      }

      const userId = session.user.id;
      const kind = inferMediaKind(file);
      const ext = (file.name.split(".").pop() || (kind === "video" ? "mp4" : "jpg"))
        .toLowerCase().replace(/[^a-z0-9]/g, "");
      const safeExt = ext || (kind === "video" ? "mp4" : "jpg");
      // Unique path so re-uploads with the same name don't collide
      const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

      // Resumable upload — handles large files, retries, progress
      await tusUpload(file, path, session.access_token, onProgress);

      const { data: pub } = supa.storage.from("profile-media").getPublicUrl(path);
      const publicUrl = pub.publicUrl;

      // Append to end of gallery
      const { data: existing } = await (supa as any)
        .from("profile_media")
        .select("sort_order")
        .eq("owner_id", userId)
        .order("sort_order", { ascending: false })
        .limit(1);
      const nextOrder = existing && existing[0] ? (existing[0].sort_order + 1) : 0;

      const { data, error } = await (supa as any)
        .from("profile_media")
        .insert({
          owner_id: userId,
          url: publicUrl,
          kind,
          caption: caption?.trim() || null,
          sort_order: nextOrder,
          ...(opts.network ? { network: opts.network } : {}),
          visibility: opts.visibility ?? "public",
          on_community_wall: (opts.visibility ?? "public") === "public" && !!opts.onWall,
        })
        .select()
        .single();
      if (error) throw error;

      return data as ProfileMedia;
    },
    onSuccess: (media) => {
      qc.invalidateQueries({ queryKey: ["profile_media", media.owner_id] });
      qc.invalidateQueries({ queryKey: ["community_wall_media"] });
    },
  });
}

/** Change who can see an item and whether it's on the Community Wall. */
export function useUpdateMediaSharing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; ownerId: string; visibility?: MediaVisibility; onWall?: boolean }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const patch: Record<string, unknown> = {};
      if (v.visibility) patch.visibility = v.visibility;
      if (v.onWall !== undefined) patch.on_community_wall = v.onWall;
      const { error } = await (supa as any).from("profile_media").update(patch).eq("id", v.id);
      if (error) throw error;
      return v;
    },
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["profile_media", v.ownerId] });
      qc.invalidateQueries({ queryKey: ["community_wall_media"] });
    },
  });
}

/** Photos and videos members have shared to the Community Wall, newest first. */
export function useCommunityWallMedia(network: NetworkKind, limit = 20) {
  return useQuery({
    queryKey: ["community_wall_media", network, limit],
    queryFn: async (): Promise<WallMedia[]> => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];
      const { data, error } = await (supa as any)
        .from("profile_media")
        .select("*")
        .eq("on_community_wall", true)
        .eq("network", network)
        .eq("flagged", false)
        .order("wall_shared_at", { ascending: false })
        .limit(limit);
      if (error) {
        console.error("useCommunityWallMedia error:", error.message);
        return [];
      }
      const rows = (data ?? []) as ProfileMedia[];
      const ids = Array.from(new Set(rows.map((r) => r.owner_id)));
      if (!ids.length) return [];
      const { data: people } = await (supa as any).from("profiles").select("id, alias, avatar_url").in("id", ids);
      const byId = new Map<string, any>((people ?? []).map((p: any) => [p.id, p]));
      return rows.map((r) => ({ ...r, owner: byId.get(r.owner_id) ?? null }));
    },
  });
}

export function useDeleteMedia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: ProfileMedia) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");

      // Extract storage path: ".../profile-media/{path}"
      const m = item.url.match(/\/profile-media\/(.+?)(\?|$)/);
      const storagePath = m ? m[1] : null;

      if (storagePath) {
        await supa.storage.from("profile-media").remove([storagePath]);
      }
      const { error } = await (supa as any)
        .from("profile_media")
        .delete()
        .eq("id", item.id);
      if (error) throw error;
      return item;
    },
    onSuccess: (item) => {
      qc.invalidateQueries({ queryKey: ["profile_media", item.owner_id] });
      qc.invalidateQueries({ queryKey: ["community_wall_media"] });
    },
  });
}

export function useUpdateCaption() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, caption, ownerId }: { id: string; caption: string; ownerId: string }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { error } = await (supa as any)
        .from("profile_media")
        .update({ caption: caption.trim() || null })
        .eq("id", id);
      if (error) throw error;
      return { ownerId };
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["profile_media", res.ownerId] });
    },
  });
}

/** Move an item up or down in sort order by swapping with its neighbour. */
export function useReorderMedia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ items, ownerId }: { items: ProfileMedia[]; ownerId: string }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");

      // Renumber sort_order to be dense starting at 0
      const updates = items.map((m, i) => ({ id: m.id, sort_order: i }));
      // Upsert each individually — small list (≤20)
      for (const u of updates) {
        await (supa as any)
          .from("profile_media")
          .update({ sort_order: u.sort_order })
          .eq("id", u.id);
      }
      return { ownerId };
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["profile_media", res.ownerId] });
    },
  });
}
