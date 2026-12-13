"use client";

import * as React from "react";
import { usePromptMediaUrl, formatDuration, type PromptMediaKind } from "@/lib/hooks/usePromptMedia";
import { Icon } from "@/components/ui/Icon";

/**
 * Plays or shows a prompt's voice note, picture or video. Pass `src` for a
 * file that hasn't been uploaded yet (a preview while editing); otherwise the
 * stored file is fetched through a short-lived signed link.
 */
export function PromptMediaView({ kind, path, src, durationS, label }: {
  kind: PromptMediaKind;
  path?: string | null;
  src?: string | null;
  durationS?: number | null;
  /** What the media is about, for screen readers (the question or caption) */
  label: string;
}) {
  const { data: signed, isLoading } = usePromptMediaUrl(src ? null : path);
  const url = src ?? signed;

  if (!url) {
    return (
      <div className="mt-2 rounded-md bg-ink/5 px-3 py-3 text-sm text-ink3">
        {isLoading ? "Loading…" : "This can't be played right now."}
      </div>
    );
  }

  if (kind === "audio") {
    return (
      <div className="mt-2 rounded-md bg-ink/5 px-3 py-2">
        <p className="flex items-center gap-1.5 text-xs text-ink3 mb-1">
          <Icon name="mic" size={14} /> Voice note{durationS ? ` · ${formatDuration(durationS)}` : ""}
        </p>
        <audio controls preload="metadata" src={url} className="w-full" aria-label={`Voice note: ${label}`} />
      </div>
    );
  }
  if (kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={label} loading="lazy" className="mt-2 w-full max-h-[420px] object-contain rounded-md bg-ink/5" />
    );
  }
  return (
    <video controls playsInline preload="metadata" src={url} aria-label={`Video: ${label}`}
      className="mt-2 w-full max-h-[420px] rounded-md bg-ink" />
  );
}
