"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/hooks/useSession";
import { useProfiles } from "@/lib/hooks/useProfiles";
import { useMyTribes } from "@/lib/hooks/useTribes";
import { useDiscussionRooms } from "@/lib/hooks/useDiscussions";
import { useMyConnections } from "@/lib/hooks/useConnections";
import { useCommunityWallFeed } from "@/lib/hooks/useWallPosts";
import { useCommunityWallMedia } from "@/lib/hooks/useProfileMedia";
import { WallMediaCard } from "@/components/media/WallMediaCard";
import { useActiveNetwork } from "@/lib/networks";
import { PostCard } from "@/components/posts/PostCard";
import { PostComposer } from "@/components/posts/PostComposer";
import { Avatar } from "@/components/ui/Avatar";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";
import { Ubuntu, Sankofa, Pyramid } from "@/components/motifs/Motifs";
import { Icon } from "@/components/ui/Icon";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { useModerationQueue } from "@/lib/hooks/useModerationQueue";
import { useMyNetworks } from "@/lib/networks";
import { useCoproAvailable } from "@/components/copro/shared";

export default function HomePage() {
  const router = useRouter();
  const { profile, loading } = useSession();
  const { data: networkProfiles = [] } = useProfiles("");
  const { data: myTribes = [] } = useMyTribes();
  const { data: rooms = [] } = useDiscussionRooms("lived_experience");
  const { data: myNetworks } = useMyNetworks();

  // This home is the lived-experience network's. Carers-only members go to theirs.
  React.useEffect(() => {
    if (myNetworks && myNetworks.length > 0 && !myNetworks.includes("lived_experience")) {
      router.replace("/carers/home");
    }
  }, [myNetworks, router]);

  // Onboarding gate: if signed in but onboarding wasn't explicitly completed,
  // send back to /onboarding. Checks the explicit timestamp rather than alias
  // (since some signup flows seed an alias by default).
  React.useEffect(() => {
    if (loading) return;
    const done = (profile as any)?.onboarding_completed_at;
    if (profile && !done) {
      router.replace("/onboarding");
    }
  }, [loading, profile, router]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  const alias = profile?.alias ?? "friend";
  const firstName = alias.split(" ")[0];
  const tags = Array.isArray(profile?.experience_tags) ? profile.experience_tags : [];

  return (
    <div>
      {/* Greeting */}
      <section className="relative">
        <p className="eyebrow">Home · Foundation</p>
        <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-tight max-w-[18ch]">
          Hello {firstName}. Here's the room today.
        </h1>
      </section>

      {/* Moderator-only card. Renders nothing for non-moderators. */}
      <ModeratorCard />

      <section className="mt-8 grid lg:grid-cols-3 gap-5">
        {/* Suggested matches */}
        <article className="surface p-5 lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="eyebrow">Suggested for you</p>
              <h2 className="font-display text-2xl">People who've been where you've been</h2>
            </div>
            {networkProfiles.length > 0 && (
              <Link href="/network" className="text-sm text-terracotta hover:underline">See all</Link>
            )}
          </div>
          {networkProfiles.length === 0 ? (
            <div className="mt-5 p-6 text-center border border-dashed border-line rounded-lg">
              <div className="text-terracotta mx-auto inline-block mb-2"><Sankofa size={32} /></div>
              <p className="text-ink2 text-sm max-w-md mx-auto">
                You're early — the network is still growing. As more members complete onboarding, your suggested matches will appear here.
              </p>
              <Link href="/network" className="mt-3 inline-flex items-center gap-1 text-terracotta text-sm hover:underline">
                Open the network <Icon name="arrow" size={14} />
              </Link>
            </div>
          ) : (
            <div className="mt-4 grid sm:grid-cols-2 gap-3">
              {[...networkProfiles].sort((a: any, b: any) => (b.matchPct ?? -1) - (a.matchPct ?? -1)).slice(0, 4).map((p: any) => (
                <Link
                  key={p.id}
                  href={`/profile/${p.id}`}
                  className="rounded-lg border border-line p-3 hover:bg-ink/[.02] transition flex gap-3"
                >
                  <Avatar name={p.alias} color={p.avatarColor ?? "#b3563a"} size={44} src={p.src} />
                  <div className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <strong className="truncate">{p.alias}</strong>
                      {p.matchPct != null && (
                        <span className="text-[11px] font-mono text-terracotta whitespace-nowrap">{p.matchPct}%</span>
                      )}
                    </div>
                    {(p.city || p.country) && (
                      <p className="text-xs text-ink3 truncate">{[p.city, p.country].filter(Boolean).join(", ")}</p>
                    )}
                    {p.prompt?.answer && (
                      <p className="mt-1 text-sm text-ink2 line-clamp-2">"{p.prompt.answer}"</p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </article>

        {/* My Tribes */}
        <aside className="surface p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl">My Tribes</h2>
            {myTribes.length > 0 && (
              <Link href="/tribes" className="text-sm text-terracotta hover:underline">All</Link>
            )}
          </div>
          {myTribes.length === 0 ? (
            <div className="mt-3 p-4 text-center border border-dashed border-line rounded-lg">
              <p className="text-ink2 text-sm">You haven't joined a Tribe yet.</p>
              <Link href="/tribes" className="mt-2 inline-block text-terracotta text-sm hover:underline">
                Start or join one →
              </Link>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {myTribes.slice(0, 4).map((t: any) => (
                <li key={t.id}>
                  <Link
                    href={`/tribes/${t.id}`}
                    className="flex items-center gap-3 rounded-md p-2 hover:bg-ink/[.03]"
                  >
                    <span
                      className="h-9 w-9 rounded-md inline-flex items-center justify-center text-bone"
                      style={{ background: t.color ?? "#2f4a32" }}
                    >
                      <Ubuntu size={20} />
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate">{t.name}</strong>
                      <span className="text-xs text-ink3 truncate">
                        {t.member_count ?? ""} {(t.member_count ?? 0) === 1 ? "member" : "members"}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </section>

      <CoproCard />

      {/* Discussions + Quick start */}
      <section className="mt-6 grid lg:grid-cols-2 gap-5">
        <article className="surface p-5">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="eyebrow">In Discussions</p>
              <h2 className="font-display text-2xl">Rooms open now</h2>
            </div>
            <Link href="/discussions" className="text-sm text-terracotta hover:underline">Open</Link>
          </div>
          {rooms.length === 0 ? (
            <p className="mt-3 text-sm text-ink3">Discussion rooms are warming up.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {rooms.slice(0, 4).map((r: any) => (
                <li key={r.id} className="py-2.5">
                  <Link
                    href="/discussions"
                    className="flex items-center justify-between gap-3 hover:text-terracotta"
                  >
                    <div className="min-w-0">
                      <span className="text-[15px] block truncate">{r.title}</span>
                      {r.blurb && <span className="text-xs text-ink3 block truncate">{r.blurb}</span>}
                    </div>
                    {r.isChat && (
                      <span className="text-[10px] font-mono bg-crisis text-bone rounded-pill px-2 py-0.5 whitespace-nowrap">
                        LIVE
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>

        <MyConnectionsCard />
      </section>

      <CommunityWallSection />

      <div className="mt-10 flex flex-wrap items-center gap-2 text-sm">
        <Chip>Pyramid · Foundation</Chip>
        <span className="text-ink3">·</span>
        <Chip>
          {tags.length} lived-experience {tags.length === 1 ? "tag" : "tags"}
        </Chip>
        <span className="text-ink3">·</span>
        <Chip>
          {myTribes.length} {myTribes.length === 1 ? "Tribe" : "Tribes"}
        </Chip>
      </div>
    </div>
  );
}

function MyConnectionsCard() {
  const { data: connections = [] } = useMyConnections();
  const accepted = connections.filter((c) => c.status === "accepted");
  const pendingIncoming = connections.filter(
    (c) => c.status === "pending" && c.direction === "incoming"
  );

  return (
    <article className="surface p-5">
      <div className="flex items-baseline justify-between">
        <div>
          <p className="eyebrow">My Connections</p>
          <h2 className="font-display text-2xl">
            {accepted.length === 0 ? "No connections yet" : `${accepted.length} in your circle`}
          </h2>
        </div>
        <Link href="/connections" className="text-sm text-terracotta hover:underline">
          See all
        </Link>
      </div>

      {pendingIncoming.length > 0 && (
        <div className="mt-3 rounded-md bg-terracotta/10 border border-terracotta/30 px-3 py-2 text-sm">
          <strong>{pendingIncoming.length}</strong> connection
          {pendingIncoming.length === 1 ? " request" : " requests"} waiting for you ·{" "}
          <Link href="/connections" className="text-terracotta hover:underline">Review</Link>
        </div>
      )}

      {accepted.length === 0 ? (
        <p className="mt-3 text-sm text-ink3">
          Visit the{" "}
          <Link href="/network" className="text-terracotta hover:underline">network</Link>{" "}
          to find people whose story echoes yours.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {accepted.slice(0, 4).map((c) => {
            const other = c.other;
            return (
              <li key={c.id}>
                <Link
                  href={other?.id ? `/profile/${other.id}` : "#"}
                  className="flex items-center gap-3 rounded-md p-2 hover:bg-ink/[.03]"
                >
                  <Avatar
                    name={other?.alias ?? "Member"}
                    src={other?.avatar_url}
                    size={36}
                  />
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{other?.alias ?? "Member"}</strong>
                    <span className="text-xs text-ink3">Connected</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex gap-2">
        <Link href="/messages" className="text-sm text-terracotta hover:underline">
          Open messages →
        </Link>
      </div>
    </article>
  );
}

function CommunityWallSection() {
  const { network } = useActiveNetwork();
  const { data: posts = [], isLoading } = useCommunityWallFeed(network);
  const { data: media = [], isLoading: mediaLoading } = useCommunityWallMedia(network);
  const { userId } = useSession();

  // Posts and photos/videos together, newest first
  const items = React.useMemo(() => [
    ...posts.map((p) => ({ kind: "post" as const, at: p.created_at, p })),
    ...media.map((m) => ({ kind: "media" as const, at: m.wall_shared_at ?? m.created_at, m })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)), [posts, media]);

  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between">
        <div>
          <p className="eyebrow">Community Wall</p>
          <h2 className="font-display text-2xl">What people are sharing publicly</h2>
        </div>
      </div>

      {userId && (
        <div className="mt-4">
          <PostComposer fixedVisibility="public" allowMedia placeholder="Share something with everyone on Cultural Therapy…" />
        </div>
      )}

      {isLoading || mediaLoading ? (
        <p className="mt-3 text-sm text-ink3">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-ink3">Nothing shared publicly yet — be the first.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((it) => it.kind === "media" ? (
            <WallMediaCard key={`m-${it.m.id}`} m={it.m} isOwner={it.m.owner_id === userId} />
          ) : (
            <PostCard
              key={it.p.id}
              post={it.p}
              canDelete={it.p.owner_id === userId}
              allowLikes={it.p.owner?.allow_wall_likes !== false}
              allowComments={it.p.owner?.allow_wall_comments !== false}
              author={{ id: it.p.owner_id, alias: it.p.owner?.alias ?? null, avatar_url: it.p.owner?.avatar_url ?? null }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ModeratorCard() {
  const isModerator = useIsModerator();
  // Skip the query entirely for non-moderators so we don't fire pointless
  // requests that RLS would just reject.
  const { data: reports = [] } = useModerationQueue();

  if (!isModerator) return null;

  const open = reports.filter((r) => r.status === "open").length;
  const crisis = reports.filter((r) => r.status === "open" && r.severity === "crisis").length;
  const high = reports.filter((r) => r.status === "open" && r.severity === "high").length;

  return (
    <section className="mt-6">
      <article
        className={`surface p-5 sm:p-6 relative overflow-hidden ${
          crisis > 0 ? "border-crisis/40 ring-2 ring-crisis/20" : ""
        }`}
      >
        <div className="flex items-start gap-4">
          <div className={`mt-0.5 inline-flex items-center justify-center h-10 w-10 rounded-full ${
            crisis > 0 ? "bg-crisis text-bone" : "bg-ink text-bone"
          }`}>
            <Icon name="shield" size={20} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="eyebrow flex items-center gap-2">
              Moderator
              {crisis > 0 && (
                <span className="rounded-pill bg-crisis text-bone px-2 py-0.5 text-[10px] font-mono">
                  CRISIS · {crisis}
                </span>
              )}
            </p>
            <h2 className="font-display text-xl sm:text-2xl mt-1 leading-tight">
              {open === 0
                ? "The queue is empty."
                : crisis > 0
                ? `${crisis} crisis report${crisis === 1 ? "" : "s"} need you now.`
                : open === 1
                ? "1 open report waiting."
                : `${open} open reports waiting.`}
            </h2>
            <p className="text-ink2 text-sm mt-1">
              {open === 0
                ? "Quiet day — nothing to triage."
                : `${high} high-severity · ${open - crisis - high} normal-severity.`}
            </p>
          </div>
          <Link
            href="/admin/moderation"
            className={`shrink-0 self-center inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium ${
              crisis > 0
                ? "bg-crisis text-bone hover:opacity-90"
                : "bg-ink text-bone hover:opacity-90"
            }`}
          >
            Open queue
            <Icon name="arrow" size={14} />
          </Link>
        </div>
      </article>
    </section>
  );
}

/** Entry point to co-production spaces (shown once they're available to this member). */
function CoproCard() {
  const { available } = useCoproAvailable("lived_experience");
  if (!available) return null;
  return (
    <section className="mt-6">
      <Link href="/coproduce" className="surface p-5 flex items-center justify-between gap-4 hover:border-ink3 transition">
        <span>
          <span className="eyebrow block">Co-production spaces</span>
          <strong className="font-display text-2xl block mt-1">Make peer support together</strong>
          <span className="text-sm text-ink2 block mt-1">Share knowledge, gather documents and shape guidance with people who've lived it.</span>
        </span>
        <span className="text-terracotta shrink-0" aria-hidden>→</span>
      </Link>
    </section>
  );
}
