"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useProfile } from "@/lib/hooks/useProfile";
import { useRecordProfileView } from "@/lib/hooks/useProfileViews";
import { WaveAction } from "@/components/profile/WaveAction";
import { useUserPrompts } from "@/lib/hooks/useMyPrompts";
import { useWallPosts } from "@/lib/hooks/useWallPosts";
import { useProfileMedia } from "@/lib/hooks/useProfileMedia";
import { useSharesTribeWith } from "@/lib/hooks/useTribes";
import { PostCard } from "@/components/posts/PostCard";
import { MediaGallery } from "@/components/media/MediaGallery";
import { ProfileTabs, useTabParam } from "@/components/profile/ProfileTabs";
import { PromptCard } from "@/components/profile/PromptCard";
import { useSession } from "@/lib/hooks/useSession";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { useOnlineStatus } from "@/lib/hooks/useOnlineStatus";
import { ReportButton } from "@/components/moderation/ReportButton";
import { CallControls } from "@/components/calls/CallControls";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { BlockButton } from "@/components/moderation/BlockButton";
import { CarerChips } from "@/components/profile/CarerChips";
import { useCarerPresence } from "@/lib/hooks/useCarerPresence";
import { useActiveNetwork } from "@/lib/networks";
import { EyeOfHorus } from "@/components/motifs/Motifs";
import { Icon } from "@/components/ui/Icon";
import { InviteToTribeModal } from "@/components/tribes/InviteToTribeModal";
import {
  useConnectionWith,
  useSendConnectionRequest,
  useAcceptConnection,
  useUserConnections,
} from "@/lib/hooks/useConnections";
import { useOrCreateThreadWith } from "@/lib/hooks/useDirectMessages";
import { useRouter } from "next/navigation";

export default function ViewProfile() {
  const params = useParams<{ id: string }>();
  const { userId: currentUserId } = useSession();
  const { data: profile, isLoading } = useProfile(params.id);
  // Show the side of their profile that belongs to the network being looked at
  const { network } = useActiveNetwork();
  const { data: prompts = [] } = useUserPrompts(params.id, network);
  const { data: carerPresence } = useCarerPresence(network === "carers" ? params.id : null);
  const { data: posts = [] } = useWallPosts(params.id);
  const { data: media = [] } = useProfileMedia(params.id);
  const profileOnline = useOnlineStatus((profile as any)?.last_seen_at);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const isOwnProfile = !!currentUserId && currentUserId === params.id;
  // "Viewed you": the database ignores moderators and anyone who's turned it off
  useRecordProfileView(!isOwnProfile && currentUserId && profile ? params.id : null);
  const isModerator = useIsModerator();
  const { data: connection } = useConnectionWith(isOwnProfile ? null : params.id);
  const { data: sharesTribe = false } = useSharesTribeWith(isOwnProfile ? null : params.id);
  const sendConnection = useSendConnectionRequest();
  const acceptConnection = useAcceptConnection();
  const orCreateThread = useOrCreateThreadWith();
  const router = useRouter();
  const [tab, setTab] = useTabParam("about");

  async function openMessage() {
    if (!params.id) return;
    try {
      const threadId = await orCreateThread.mutateAsync(params.id);
      router.push(`/messages/${threadId}`);
    } catch (_) {}
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="py-20 text-center">
        <p className="font-display text-xl">Profile not found.</p>
        <Link href="/network" className="mt-3 inline-block text-terracotta hover:underline">
          Back to network
        </Link>
      </div>
    );
  }

  const alias = (profile as any).alias ?? "Member";
  const bio: string | null = (profile as any).bio ?? null;
  const city = (profile as any).city ?? "";
  const country = (profile as any).country ?? "";
  const descent: string[] = (profile as any).descent ?? [];
  const languages: string[] = (profile as any).languages ?? [];
  const languagesUnderstood: string[] = (profile as any).languages_understood ?? [];
  const tags: string[] = (profile as any).experience_tags ?? [];
  const verified = (profile as any).id_verified ?? false;
  const avatarColor = (profile as any).avatar_color ?? "#b3563a";
  const avatarUrl = (profile as any).avatar_url ?? null;
  const acceptsTribe = (profile as any).accepts_tribe_requests !== false;
  const acceptsDms = (profile as any).accepts_dms !== false;
  const acceptsCalls = (profile as any).accepts_calls === true;
  const acceptsVideo = (profile as any).accepts_video === true;
  const birthYear: number | null = (profile as any).birth_year ?? null;
  const socialLinks: { platform: string; url: string }[] =
    (profile as any).social_links ?? [];
  const connectionsVisibility: "public" | "tribe" | "private" =
    ((profile as any).connections_visibility as any) ?? "tribe";
  const age = birthYear ? new Date().getFullYear() - birthYear : null;

  const locationLine = [
    age ? `${age}` : null,
    [city, country].filter(Boolean).join(", "),
    descent.join(" · "),
  ].filter(Boolean).join(" · ");

  // Should the viewer see the Connections tab on this profile?
  const showConnectionsTab =
    connectionsVisibility === "public" ||
    (connectionsVisibility === "tribe" && sharesTribe);

  return (
    <div>
      <Link href="/network" className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> Back to network
      </Link>

      <section className="mt-3 surface p-6 sm:p-8 relative overflow-hidden">
        <div className="absolute -top-8 -right-8 opacity-10 text-terracotta">
          <EyeOfHorus size={220} />
        </div>
        <div className="relative flex flex-col sm:flex-row gap-5 sm:items-end">
          <Avatar
            name={alias}
            color={avatarColor}
            size={96}
            src={avatarUrl}
            online={profileOnline}
          />
          <div className="flex-1">
            <h1 className="font-display text-4xl mt-1 leading-tight">{alias}</h1>
            {locationLine && <p className="text-ink2 mt-1">{locationLine}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {network === "carers"
                ? <CarerChips presence={carerPresence} />
                : tags.map((t) => <Chip key={t}>{t}</Chip>)}
              {network === "carers" && (profile as any)?.is_carer_supporter && (
                <Chip className="border-forest text-forest">Carer Supporter</Chip>
              )}
              {verified && <Chip className="border-forest text-forest">ID verified</Chip>}
            </div>
          </div>
          {!isOwnProfile && currentUserId && (
            <div className="flex flex-col items-stretch sm:items-end gap-2">
              <ConnectAction
                connection={connection}
                pending={sendConnection.isPending || acceptConnection.isPending}
                onSend={async (note) => {
                  await sendConnection.mutateAsync({ recipientId: params.id, message: note });
                }}
                onAccept={async () => {
                  if (connection?.id) {
                    try { await acceptConnection.mutateAsync(connection.id); } catch (_) {}
                  }
                }}
                alias={alias}
              />

              {/* Waves: a hello before connecting (not once connected or a request is waiting) */}
              {!connection && (
                <WaveAction
                  otherId={params.id}
                  me={currentUserId}
                  firstName={alias.split(" ")[0]}
                  acceptsWaves={(profile as any)?.accepts_waves !== false}
                />
              )}

              {acceptsTribe && (
                <button
                  onClick={() => setInviteOpen(true)}
                  className="text-xs text-terracotta hover:underline self-end"
                >
                  Invite {alias.split(" ")[0]} to one of your Tribes
                </button>
              )}

              {connection?.status === "accepted" ? (
                <button
                  onClick={openMessage}
                  disabled={orCreateThread.isPending}
                  className="text-xs text-terracotta hover:underline self-end"
                >
                  {orCreateThread.isPending ? "Opening…" : `Message ${alias.split(" ")[0]}`}
                </button>
              ) : (
                <span
                  className="text-xs text-ink3 self-end"
                  title="Connect first to send a message"
                >
                  Message · connect first
                </span>
              )}

              {/* Moderators only: call this member (not recorded) */}
              {isModerator && !isOwnProfile && (
                <div className="self-end">
                  <CallControls recipientId={params.id} recipientAlias={alias} label="Moderator call" />
                </div>
              )}

              <div className="self-end flex items-center gap-4">
                <ReportButton
                  targetKind="profile"
                  targetTable="profiles"
                  targetId={params.id}
                  targetLabel={`${alias}'s profile`}
                  variant="link"
                />
                <BlockButton userId={params.id} alias={alias} />
              </div>
            </div>
          )}
        </div>
      </section>

      <ProfileTabs
        active={tab}
        onChange={setTab}
        showConnections={showConnectionsTab}
        postCount={posts.length}
        mediaCount={media.length}
      />

      <section className="mt-6 grid lg:grid-cols-[1fr_320px] gap-6">
        <div>
          {tab === "about" && (
            <ViewAboutTab
              bio={bio}
              media={media}
              ownerId={params.id}
              prompts={prompts}
              promptsTitle={network === "carers" ? "Carer prompts" : "Prompts"}
              alias={alias}
              allowPromptLikes={(profile as any)?.allow_prompt_likes !== false}
              allowPromptComments={(profile as any)?.allow_prompt_comments !== false}
            />
          )}

          {tab === "wall" && (
            <div>
              <h2 className="font-display text-2xl mb-3">Wall</h2>
              {posts.length === 0 ? (
                <div className="surface p-6 text-center">
                  <p className="text-ink3 text-sm">{alias} hasn't posted anything visible to you.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {posts.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      canDelete={false}
                      allowLikes={(profile as any)?.allow_wall_likes !== false}
                      allowComments={(profile as any)?.allow_wall_comments !== false}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === "connections" && showConnectionsTab && (
            <ViewConnectionsTab profileId={params.id} alias={alias} />
          )}
        </div>

        <InviteToTribeModal
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          targetUserId={params.id}
          targetAlias={alias}
        />

        <aside className="space-y-5">
          {(languages.length > 0 || languagesUnderstood.length > 0) && (
            <div className="surface p-5">
              <h3 className="font-display text-lg">Languages</h3>
              {languages.length > 0 && (
                <p className="text-ink2 mt-1 text-sm">
                  <span className="text-ink3 text-xs">Speaks: </span>
                  {languages.join(" · ")}
                </p>
              )}
              {languagesUnderstood.length > 0 && (
                <p className="text-ink2 mt-1 text-sm">
                  <span className="text-ink3 text-xs">Understands: </span>
                  {languagesUnderstood.join(" · ")}
                </p>
              )}
            </div>
          )}

          {socialLinks.length > 0 && (
            <div className="surface p-5">
              <h3 className="font-display text-lg">Find them elsewhere</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {socialLinks.map((l, i) => (
                  <li key={i}>
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-terracotta hover:underline inline-flex items-center gap-1.5 break-all"
                    >
                      <span className="capitalize text-ink3 text-xs font-mono">{l.platform}</span>
                      <span>{l.url.replace(/^https?:\/\//, "")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="surface p-5">
            <h3 className="font-display text-lg">Open to</h3>
            <ul className="mt-2 text-sm text-ink2 space-y-1">
              {acceptsTribe && <li>Tribe requests</li>}
              {acceptsDms && <li>Direct messages</li>}
              {acceptsCalls && <li>Voice calls (peer-supporter)</li>}
              {acceptsVideo && <li>Video calls (peer-supporter)</li>}
              {!acceptsCalls && !acceptsVideo && (
                <li className="text-ink3">Calls & video — off</li>
              )}
            </ul>
          </div>
        </aside>
      </section>
    </div>
  );
}

function ViewAboutTab({ bio, media, ownerId, prompts, promptsTitle, alias, allowPromptLikes, allowPromptComments }: {
  bio: string | null;
  media: any[];
  ownerId: string;
  prompts: any[];
  promptsTitle: string;
  alias: string;
  allowPromptLikes: boolean;
  allowPromptComments: boolean;
}) {
  return (
    <div className="space-y-6">
      {bio ? (
        <div className="surface p-5 sm:p-6">
          <p className="eyebrow mb-2">About {alias.split(" ")[0]}</p>
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{bio}</p>
        </div>
      ) : (
        <div className="surface p-5 text-center text-ink3 text-sm">
          {alias} hasn't written a bio yet.
        </div>
      )}

      {media.length > 0 && (
        <div>
          <h3 className="font-display text-xl mb-3">Photos & videos</h3>
          <MediaGallery items={media} ownerId={ownerId} canEdit={false} />
        </div>
      )}

      {prompts.length > 0 && (
        <div>
          <h3 className="font-display text-xl mb-3">{promptsTitle}</h3>
          <ul className="grid sm:grid-cols-2 gap-3">
            {prompts.map((p: any) => (
              <PromptCard
                key={p.id}
                prompt={p}
                allowLikes={allowPromptLikes}
                allowComments={allowPromptComments}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ViewConnectionsTab({ profileId, alias }: { profileId: string; alias: string }) {
  const { data: connections = [], isLoading } = useUserConnections(profileId);

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="h-5 w-5 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  if (connections.length === 0) {
    return (
      <div className="surface p-6 text-center">
        <p className="text-ink2 text-sm">{alias} hasn't accepted any connections yet.</p>
      </div>
    );
  }

  return (
    <ul className="grid sm:grid-cols-2 gap-3">
      {connections.map((c) => (
        <li key={c.connection_id} className="surface p-4">
          <Link href={`/profile/${c.other_id}`} className="flex items-center gap-3">
            <Avatar name={c.other_alias ?? "Member"} src={c.other_avatar_url} size={48} />
            <div className="min-w-0">
              <strong className="block truncate">{c.other_alias ?? "Member"}</strong>
              <span className="text-xs text-ink3">Connected</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const NOTE_MAX = 200;

/** "Connect with …", with an optional note of up to 200 characters. */
function ConnectWithNote({ alias, pending, onSend }: {
  alias: string;
  pending: boolean;
  onSend: (note?: string) => Promise<void> | void;
}) {
  const first = alias.split(" ")[0];
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  if (!open) {
    return <Button onClick={() => setOpen(true)}>Connect with {first}</Button>;
  }
  return (
    <div className="w-full sm:w-80 surface p-3 text-left">
      <label htmlFor="connect-note" className="text-sm text-ink">Add a note (optional)</label>
      <p className="text-xs text-ink3 mt-0.5">
        Say why you&apos;d like to connect. A short, personal note makes it more likely {first} will say yes.
      </p>
      <textarea
        id="connect-note"
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
        maxLength={NOTE_MAX}
        rows={3}
        autoFocus
        placeholder={`Hi ${first}, …`}
        className="mt-2 w-full rounded-md border border-line bg-bone px-3 py-2 text-[15px] outline-none focus:border-ink resize-none"
      />
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className={`text-xs ${note.length >= NOTE_MAX ? "text-crisis" : "text-ink3"}`}>{note.length}/{NOTE_MAX}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => { setOpen(false); setErr(null); }} disabled={pending}>Cancel</Button>
          <Button
            size="sm"
            disabled={pending}
            onClick={async () => {
              setErr(null);
              try { await onSend(note.trim() || undefined); setOpen(false); }
              catch (e: any) { setErr(e?.message ?? "Couldn't send your request."); }
            }}
          >
            {pending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </div>
      {err && <p className="mt-1.5 text-xs text-crisis">{err}</p>}
    </div>
  );
}

function ConnectAction({
  connection, onSend, onAccept, pending, alias,
}: {
  connection: any;
  onSend: (note?: string) => Promise<void> | void;
  onAccept: () => void;
  pending: boolean;
  alias: string;
}) {
  if (!connection) {
    return <ConnectWithNote alias={alias} pending={pending} onSend={onSend} />;
  }

  if (connection.status === "accepted") {
    return (
      <Button variant="outline" disabled>
        ✓ Connected
      </Button>
    );
  }

  if (connection.status === "pending") {
    if (connection.direction === "incoming") {
      return (
        <div className="flex flex-col items-stretch sm:items-end gap-2">
          {connection.message && (
            <div className="sm:max-w-xs surface px-3 py-2 text-left">
              <p className="text-xs text-ink3">{alias.split(" ")[0]}&apos;s note</p>
              <p className="text-[15px] text-ink mt-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]">{connection.message}</p>
              <div className="mt-1">
                <ReportButton targetKind="message" targetTable="connections" targetId={connection.id} targetLabel="this note" />
              </div>
            </div>
          )}
          <Button onClick={onAccept} disabled={pending}>
            {pending ? "Accepting…" : `Accept ${alias.split(" ")[0]}'s request`}
          </Button>
        </div>
      );
    }
    return (
      <Button variant="outline" disabled>
        ✓ Request sent
      </Button>
    );
  }

  return <ConnectWithNote alias={alias} pending={pending} onSend={onSend} />;
}
