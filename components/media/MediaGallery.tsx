"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import {
  useDeleteMedia,
  useReorderMedia,
  useUpdateMediaSharing,
  type MediaVisibility,
  type ProfileMedia,
} from "@/lib/hooks/useProfileMedia";
import { VIS_OPTIONS } from "@/lib/hooks/useWallPosts";
import { InteractionsSection } from "@/components/interactions/InteractionsSection";
import { useSession } from "@/lib/hooks/useSession";
import { useProfile } from "@/lib/hooks/useProfile";
import { ReportButton } from "@/components/moderation/ReportButton";
import {
  useMediaInteractions,
  useLikeMedia,
  useUnlikeMedia,
  useMediaComments,
  useAddMediaComment,
  useDeleteMediaComment,
} from "@/lib/hooks/useMediaInteractions";

/**
 * Source of truth for rendering: trust the DB `kind` first, but if the URL
 * extension says video, treat it as video. This catches items uploaded
 * before the inferMediaKind fix where file.type was empty and we stored
 * 'image' incorrectly.
 */
function resolveKind(item: ProfileMedia): "image" | "video" {
  if (item.kind === "video") return "video";
  if (/\.(mp4|m4v|mov|webm|mkv|avi|ogv|ogg)(\?|$)/i.test(item.url)) return "video";
  return "image";
}

export function MediaGallery({
  items,
  ownerId,
  canEdit,
}: {
  items: ProfileMedia[];
  ownerId: string;
  canEdit: boolean;
}) {
  const [openIdx, setOpenIdx] = React.useState<number | null>(null);
  const del = useDeleteMedia();
  const reorder = useReorderMedia();
  const [localItems, setLocalItems] = React.useState(items);
  const { userId } = useSession();
  const isOwner = !!userId && userId === ownerId;

  // Keep local order in sync with server
  React.useEffect(() => setLocalItems(items), [items]);

  if (items.length === 0) {
    if (!canEdit) {
      return (
        <div className="surface p-6 text-center">
          <p className="text-ink3 text-sm">No photos or videos yet.</p>
        </div>
      );
    }
    return null;
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= localItems.length) return;
    const next = [...localItems];
    [next[i], next[j]] = [next[j], next[i]];
    setLocalItems(next);
    reorder.mutate({ items: next, ownerId });
  }

  return (
    <div>
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {localItems.map((m, i) => (
          <li
            key={m.id}
            className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-ink/5 surface"
          >
            <button
              onClick={() => setOpenIdx(i)}
              className="block h-full w-full"
              aria-label={m.caption || "Open media"}
            >
              {resolveKind(m) === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.url} alt={m.caption ?? ""} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <>
                  <video
                    src={m.url}
                    className="h-full w-full object-cover"
                    muted
                    playsInline
                    preload="metadata"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-ink/30 text-bone">
                    <Icon name="play" size={32} />
                  </span>
                </>
              )}
            </button>

            {isOwner && <SharingBadge m={m} />}

            {m.caption && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent text-bone text-xs p-2 line-clamp-2 pointer-events-none">
                {m.caption}
              </div>
            )}

            {canEdit && (
              <div className="absolute top-1.5 right-1.5 flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition">
                {i > 0 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); move(i, -1); }}
                    className="h-6 w-6 rounded-full bg-ink/70 text-bone text-xs hover:bg-ink"
                    aria-label="Move left"
                  >
                    ‹
                  </button>
                )}
                {i < localItems.length - 1 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); move(i, 1); }}
                    className="h-6 w-6 rounded-full bg-ink/70 text-bone text-xs hover:bg-ink"
                    aria-label="Move right"
                  >
                    ›
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm("Delete this item?")) del.mutate(m);
                  }}
                  className="h-6 w-6 rounded-full bg-crisis text-bone text-xs hover:opacity-90"
                  aria-label="Delete"
                >
                  ×
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <Modal
        open={openIdx !== null}
        onClose={() => setOpenIdx(null)}
        size="lg"
        title={openIdx !== null ? (localItems[openIdx].caption || "Media") : ""}
      >
        {openIdx !== null && (
          <div>
            <div className="bg-ink rounded-md overflow-hidden flex items-center justify-center max-h-[70dvh]">
              {resolveKind(localItems[openIdx]) === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={localItems[openIdx].url}
                  alt={localItems[openIdx].caption ?? ""}
                  className="max-h-[70dvh] max-w-full object-contain"
                />
              ) : (
                <video
                  src={localItems[openIdx].url}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-[70dvh] max-w-full"
                >
                  {/* Fallback if browser can't decode the codec */}
                  <p className="text-bone p-6 text-center">
                    Your browser can't play this video.{" "}
                    <a href={localItems[openIdx].url} target="_blank" rel="noopener noreferrer" className="underline">
                      Download it instead
                    </a>.
                  </p>
                </video>
              )}
            </div>
            {localItems[openIdx].caption && (
              <p className="mt-3 text-sm text-ink2 [overflow-wrap:anywhere]">{localItems[openIdx].caption}</p>
            )}

            {isOwner && <SharingControls m={localItems[openIdx]} ownerId={ownerId} />}

            <MediaInteractionsRow
              mediaId={localItems[openIdx].id}
              ownerId={ownerId}
            />

            {!canEdit && !isOwner && (
              <div className="mt-3 flex justify-end">
                <ReportButton
                  targetKind="post"
                  targetTable="profile_media"
                  targetId={localItems[openIdx].id}
                  targetLabel="this media"
                  variant="link"
                />
              </div>
            )}

            <div className="mt-3 flex items-center justify-between text-xs text-ink3">
              <span>{openIdx + 1} / {localItems.length}</span>
              <div className="flex gap-2">
                <button
                  disabled={openIdx === 0}
                  onClick={() => setOpenIdx((openIdx ?? 0) - 1)}
                  className="px-3 py-1 rounded-md hover:bg-ink/5 disabled:opacity-30"
                >
                  ‹ Previous
                </button>
                <button
                  disabled={openIdx >= localItems.length - 1}
                  onClick={() => setOpenIdx((openIdx ?? 0) + 1)}
                  className="px-3 py-1 rounded-md hover:bg-ink/5 disabled:opacity-30"
                >
                  Next ›
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function MediaInteractionsRow({ mediaId, ownerId }: { mediaId: string; ownerId: string }) {
  const { userId } = useSession();
  const { data: ownerProfile } = useProfile(ownerId);
  const { data: interactions } = useMediaInteractions(mediaId);
  const like = useLikeMedia();
  const unlike = useUnlikeMedia();
  const { data: comments = [], isLoading: commentsLoading } = useMediaComments(mediaId);
  const addComment = useAddMediaComment();
  const delComment = useDeleteMediaComment();

  const allowLikes    = (ownerProfile as any)?.allow_media_likes    !== false;
  const allowComments = (ownerProfile as any)?.allow_media_comments !== false;

  const iLiked = interactions?.iLiked ?? false;
  const likeCount = interactions?.likeCount ?? 0;
  const commentCount = interactions?.commentCount ?? 0;

  function toggleLike() {
    if (iLiked) unlike.mutate(mediaId);
    else like.mutate(mediaId);
  }

  return (
    <InteractionsSection
      iLiked={iLiked}
      likeCount={likeCount}
      commentCount={commentCount}
      onToggleLike={toggleLike}
      pendingLike={like.isPending || unlike.isPending}
      comments={comments}
      isLoadingComments={commentsLoading}
      onAddComment={async (body) => {
        await addComment.mutateAsync({ mediaId, body });
      }}
      onDeleteComment={async (commentId) => {
        await delComment.mutateAsync({ commentId, mediaId });
      }}
      currentUserId={userId ?? null}
      variant="modal"
      allowLikes={allowLikes}
      allowComments={allowComments}
      commentsTable="media_comments"
    />
  );
}

const VIS_SHORT: Record<MediaVisibility, string> = { public: "Public", tribe: "My Tribes", private: "Just me" };

/** Owner-only tile label: who can see it, and whether it's on the wall. */
function SharingBadge({ m }: { m: ProfileMedia }) {
  const vis = m.visibility ?? "public";
  if (vis === "public" && !m.on_community_wall) return null;
  return (
    <span className="absolute top-1.5 left-1.5 rounded-pill bg-ink/70 text-bone text-[10px] px-2 py-0.5 pointer-events-none">
      {m.on_community_wall ? "On the wall" : VIS_SHORT[vis]}
    </span>
  );
}

/** Owner: who can see this item, and whether it's on the Community Wall. */
function SharingControls({ m, ownerId }: { m: ProfileMedia; ownerId: string }) {
  const update = useUpdateMediaSharing();
  const [err, setErr] = React.useState<string | null>(null);
  const vis = m.visibility ?? "public";
  const onWall = !!m.on_community_wall;

  async function save(patch: { visibility?: MediaVisibility; onWall?: boolean }) {
    setErr(null);
    try { await update.mutateAsync({ id: m.id, ownerId, ...patch }); }
    catch (e: any) { setErr(e?.message ?? "Couldn't save that. Please try again."); }
  }

  return (
    <div className="mt-3 rounded-lg border border-line p-3 text-sm space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`vis-${m.id}`} className="text-ink3">Who can see this</label>
        <select
          id={`vis-${m.id}`}
          value={vis}
          onChange={(e) => save({ visibility: e.target.value as MediaVisibility })}
          disabled={update.isPending}
          className="rounded-md border border-line bg-bone px-2 py-1.5 text-sm"
        >
          {VIS_OPTIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
        </select>
        <span className="text-xs text-ink3">{VIS_OPTIONS.find((v) => v.value === vis)?.description}</span>
      </div>
      <label className={`flex items-start gap-2 ${vis !== "public" ? "opacity-50" : ""}`}>
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4"
          checked={onWall}
          disabled={vis !== "public" || update.isPending}
          onChange={(e) => save({ onWall: e.target.checked })}
        />
        <span>
          Show on the Community Wall
          <span className="block text-xs text-ink3">
            {vis === "public" ? "Everyone in this network sees it on their home page." : "Only Public photos and videos can go on the wall."}
          </span>
        </span>
      </label>
      {err && <p className="text-crisis text-xs">{err}</p>}
    </div>
  );
}
