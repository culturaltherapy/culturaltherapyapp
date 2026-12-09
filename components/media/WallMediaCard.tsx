"use client";
// A photo or video shared to the Community Wall (migration 050).

import * as React from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { MediaInteractionsRow } from "@/components/media/MediaGallery";
import { useUpdateMediaSharing, type WallMedia } from "@/lib/hooks/useProfileMedia";
import { timeAgo } from "@/lib/utils";

function isVideo(m: WallMedia) {
  return m.kind === "video" || /\.(mp4|m4v|mov|webm|mkv|avi|ogv|ogg)(\?|$)/i.test(m.url);
}

export function WallMediaCard({ m, isOwner }: { m: WallMedia; isOwner: boolean }) {
  const update = useUpdateMediaSharing();
  const [err, setErr] = React.useState<string | null>(null);

  async function takeOff() {
    setErr(null);
    try { await update.mutateAsync({ id: m.id, ownerId: m.owner_id, onWall: false }); }
    catch (e: any) { setErr(e?.message ?? "Couldn't do that. Please try again."); }
  }

  return (
    <li className="surface p-4">
      <Link href={`/profile/${m.owner_id}`} className="flex items-center gap-2.5 mb-3">
        <Avatar name={m.owner?.alias ?? "Member"} src={m.owner?.avatar_url} size={32} />
        <strong className="text-sm hover:underline">{m.owner?.alias ?? "Member"}</strong>
      </Link>
      <div className="flex items-baseline justify-between text-xs text-ink3 gap-3">
        <span className="inline-flex items-center gap-1.5">
          <Icon name={isVideo(m) ? "play" : "camera"} size={12} />
          {timeAgo(m.wall_shared_at ?? m.created_at)}
        </span>
        <span className="font-mono uppercase">Public</span>
      </div>
      <div className="mt-2 bg-ink rounded-md overflow-hidden flex items-center justify-center max-h-[60dvh]">
        {isVideo(m) ? (
          <video src={m.url} controls playsInline preload="metadata" className="max-h-[60dvh] max-w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.url} alt={m.caption ?? ""} loading="lazy" decoding="async" className="max-h-[60dvh] max-w-full object-contain" />
        )}
      </div>
      {m.caption && <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{m.caption}</p>}

      <MediaInteractionsRow mediaId={m.id} ownerId={m.owner_id} />

      <div className="mt-2 flex justify-end">
        {isOwner ? (
          <button type="button" onClick={takeOff} disabled={update.isPending} className="text-xs text-ink3 underline underline-offset-2 py-1">
            Take off the wall
          </button>
        ) : (
          <ReportButton targetKind="post" targetTable="profile_media" targetId={m.id} targetLabel="this media" variant="link" />
        )}
      </div>
      {err && <p className="mt-1 text-xs text-crisis">{err}</p>}
    </li>
  );
}
