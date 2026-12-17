"use client";

import { useDmVoiceUrl } from "@/lib/hooks/useDmVoice";
import { formatDuration } from "@/lib/hooks/usePromptMedia";
import { Icon } from "@/components/ui/Icon";

/** Plays a voice note from a conversation (or a local preview via `src`). */
export function VoiceNotePlayer({ path, src, durationS, dark = false }: {
  path?: string | null;
  src?: string | null;
  durationS?: number | null;
  dark?: boolean;
}) {
  const { data: signed, isLoading } = useDmVoiceUrl(src ? null : path);
  const url = src ?? signed;
  return (
    <div className="min-w-[220px]">
      <p className={`flex items-center gap-1.5 text-xs mb-1 ${dark ? "text-bone/70" : "text-ink3"}`}>
        <Icon name="mic" size={12} /> Voice note{durationS ? ` · ${formatDuration(durationS)}` : ""}
      </p>
      {url ? (
        <audio controls preload="metadata" src={url} className="w-full max-w-[280px] h-10" aria-label="Voice note" />
      ) : (
        <p className={`text-xs ${dark ? "text-bone/70" : "text-ink3"}`}>{isLoading ? "Loading…" : "This voice note can't be played right now."}</p>
      )}
    </div>
  );
}
