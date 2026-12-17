"use client";
// Voice notes in direct messages (migration 062). Recordings go in the
// PRIVATE 'dm-media' bucket at "<thread id>/<sender id>/<file>"; only the
// two people in the conversation can play them (and moderators, once the
// conversation has been reported).

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { baseMime } from "@/lib/hooks/usePromptMedia";

export const DM_MEDIA_BUCKET = "dm-media";

const EXT: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3", "audio/aac": "aac", "audio/wav": "wav", "audio/x-wav": "wav",
};

export async function uploadDmVoice(threadId: string, me: string, blob: Blob): Promise<{ path: string; mime: string }> {
  const supa = getSupabaseBrowser();
  if (!supa) throw new Error("Not configured");
  const mime = baseMime(blob.type) || "audio/webm";
  const ext = EXT[mime];
  if (!ext) throw new Error("This recording format isn't supported.");
  const path = `${threadId}/${me}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supa.storage.from(DM_MEDIA_BUCKET).upload(path, blob, { contentType: mime, upsert: false });
  if (error) throw error;
  return { path, mime };
}

/** A short-lived link to play a voice note (null if not allowed). */
export function useDmVoiceUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["dm_voice_url", path],
    enabled: !!path,
    staleTime: 45 * 60_000,
    queryFn: async (): Promise<string | null> => {
      const supa = getSupabaseBrowser();
      if (!supa || !path) return null;
      const { data, error } = await supa.storage.from(DM_MEDIA_BUCKET).createSignedUrl(path, 3600);
      if (error) return null;
      return data?.signedUrl ?? null;
    },
  });
}
