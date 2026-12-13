"use client";
// Voice notes, pictures and short videos as prompt answers (migration 056).
//
// Files go in the PRIVATE 'prompt-media' bucket at "<user_id>/<random>.<ext>".
// They're played through short-lived signed links, and the database only
// signs a link for someone who's allowed to read the prompt itself, so a
// Tribe-only or private prompt's media follows the same rule as its words.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/shrinkImage";
import { tusUpload } from "@/lib/hooks/useProfileMedia";

export const PROMPT_MEDIA_BUCKET = "prompt-media";
export type PromptMediaKind = "audio" | "image" | "video";

export const PROMPT_MEDIA_LIMITS = {
  audioSeconds: 5 * 60,
  videoSeconds: 2 * 60,
  imageBytes: 10 * 1024 * 1024,
  fileBytes: 200 * 1024 * 1024, // matches the bucket's file_size_limit
};

export type PromptMedia = {
  kind: PromptMediaKind;
  path: string;
  mime: string | null;
  durationS: number | null;
};

/** "1:05" */
export function formatDuration(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Content type without codec details ("audio/webm;codecs=opus" → "audio/webm"). */
export function baseMime(type: string): string {
  return (type || "").split(";")[0].trim().toLowerCase();
}

const EXT: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3", "audio/aac": "aac", "audio/wav": "wav", "audio/x-wav": "wav",
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "image/heic": "heic", "image/heif": "heif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};
export const ALLOWED_PROMPT_MIME = Object.keys(EXT);

/** The kind of answer a file can be, or null if it isn't allowed. */
export function kindForFile(file: Blob): PromptMediaKind | null {
  const t = baseMime(file.type);
  if (!EXT[t]) return null;
  return t.startsWith("audio/") ? "audio" : t.startsWith("image/") ? "image" : "video";
}

/**
 * Length of an audio or video file in seconds, or null if the browser can't
 * tell. Recordings from Chrome report "Infinity" until you seek to the end,
 * so we nudge it.
 */
export function readDuration(blob: Blob, kind: "audio" | "video"): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    const url = URL.createObjectURL(blob);
    let done = false;
    const finish = (v: number | null) => {
      if (done) return; done = true;
      URL.revokeObjectURL(url); el.removeAttribute("src"); resolve(v);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) return finish(el.duration);
      el.ontimeupdate = () => { if (Number.isFinite(el.duration)) finish(el.duration); };
      try { el.currentTime = 1e101; } catch { finish(null); }
    };
    el.onerror = () => finish(null);
    setTimeout(() => finish(null), 8000);
    el.src = url;
  });
}

/**
 * Checks a file against the limits. Returns a message for the member, or
 * null if it's fine.
 */
export async function checkPromptMedia(blob: Blob, kind: PromptMediaKind, knownDuration?: number | null): Promise<{ error: string | null; durationS: number | null }> {
  if (kind === "image") {
    return { error: blob.size > PROMPT_MEDIA_LIMITS.imageBytes ? "Pictures can be up to 10 MB." : null, durationS: null };
  }
  if (blob.size > PROMPT_MEDIA_LIMITS.fileBytes) {
    return { error: "That file is too big (the limit is 200 MB). Try a shorter clip.", durationS: null };
  }
  const d = knownDuration ?? (await readDuration(blob, kind));
  const max = kind === "audio" ? PROMPT_MEDIA_LIMITS.audioSeconds : PROMPT_MEDIA_LIMITS.videoSeconds;
  if (d != null && d > max + 2) {
    return { error: kind === "audio" ? "Voice notes can be up to 5 minutes." : "Videos can be up to 2 minutes.", durationS: d };
  }
  return { error: null, durationS: d };
}

/** Uploads one prompt answer's file and returns where it went. */
export async function uploadPromptMedia(
  userId: string,
  blob: Blob,
  kind: PromptMediaKind,
  onProgress?: (pct: number) => void,
): Promise<{ path: string; mime: string; size: number }> {
  const supa = getSupabaseBrowser();
  if (!supa) throw new Error("Not configured");
  let file = blob;
  if (kind === "image") file = await shrinkImage(blob, 1600);
  const mime = baseMime(file.type) || "application/octet-stream";
  const ext = EXT[mime];
  if (!ext) throw new Error("That file type isn't supported.");
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;

  if (file.size > 6 * 1024 * 1024) {
    // Big files (mostly videos) upload in pieces and resume if the connection drops
    const { data: { session } } = await supa.auth.getSession();
    if (!session) throw new Error("Please sign in again.");
    await tusUpload(file as File, path, session.access_token, onProgress, PROMPT_MEDIA_BUCKET, mime);
  } else {
    const { error } = await supa.storage.from(PROMPT_MEDIA_BUCKET).upload(path, file, { contentType: mime, upsert: false });
    if (error) throw error;
    onProgress?.(100);
  }
  return { path, mime, size: file.size };
}

/** Deletes files that no prompt uses any more. Failures are ignored. */
export async function removePromptMedia(paths: string[]) {
  const supa = getSupabaseBrowser();
  if (!supa || paths.length === 0) return;
  await supa.storage.from(PROMPT_MEDIA_BUCKET).remove(paths).catch(() => undefined);
}

/** A short-lived link to play or show a prompt's file (null if not allowed). */
export function usePromptMediaUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["prompt_media_url", path],
    enabled: !!path,
    staleTime: 45 * 60_000, // links last an hour
    queryFn: async (): Promise<string | null> => {
      const supa = getSupabaseBrowser();
      if (!supa || !path) return null;
      const { data, error } = await supa.storage.from(PROMPT_MEDIA_BUCKET).createSignedUrl(path, 3600);
      if (error) return null;
      return data?.signedUrl ?? null;
    },
  });
}
