"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { cn, timeAgo } from "@/lib/utils";
import type { NetworkKind } from "@/lib/networks";
import {
  useCoproSpace, useCoproMembers, useCoproThreads, useCoproDocuments, useUpdateCoproSpace,
  useRequestCoproSpace, useCancelCoproRequest, useRespondCoproRequest, type CoproSpace,
} from "@/lib/hooks/useCopro";
import { CoproMotif, useCoproAvailable, ROLE_LABEL } from "@/components/copro/shared";
import { DiscussionsTab } from "@/components/copro/DiscussionsTab";
import { DocumentsTab } from "@/components/copro/DocumentsTab";
import { MembersTab } from "@/components/copro/MembersTab";
import { DecisionsTab } from "@/components/copro/DecisionsTab";
import { NotesTab } from "@/components/copro/NotesTab";
import { MeetingsTab } from "@/components/copro/MeetingsTab";
import { useCoproMeetings } from "@/lib/hooks/useCoproMeetings";
import { useCoproNotes } from "@/lib/hooks/useCoproNotes";
import { useCoproDecisions } from "@/lib/hooks/useCoproKnowledge";
import { useSession } from "@/lib/hooks/useSession";

const TABS = ["overview", "meetings", "discussions", "notes", "documents", "decisions", "members"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { overview: "Overview", meetings: "Meetings", discussions: "Discussions", notes: "Notes", documents: "Documents", decisions: "Decisions", members: "Members" };

export default function CoproSpacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const { data: space, isLoading } = useCoproSpace(id);
  const network = ((space?.networks?.[0]) ?? "lived_experience") as NetworkKind;
  const { available, loading } = useCoproAvailable(network);
  const initial = (search.get("tab") as Tab) ?? "overview";
  const [tab, setTab] = React.useState<Tab>(TABS.includes(initial) ? initial : "overview");
  const openItemId = search.get("item");
  // Following a link changes ?tab=…&item=…; keep the open tab in step
  React.useEffect(() => {
    const t = search.get("tab") as Tab | null;
    if (t && TABS.includes(t)) setTab(t);
  }, [search]);

  // An item id opens that discussion, note or document straight away
  function choose(t: Tab, item?: string) {
    setTab(t);
    router.replace(`/coproduce/${id}?tab=${t}${item ? `&item=${item}` : ""}`, { scroll: false });
  }

  if (isLoading || loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" /></div>;
  }
  if (!space || !available) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-xl">This space isn't available.</p>
        <Link href="/coproduce" className="mt-3 inline-block text-terracotta hover:underline">Back to co-production spaces</Link>
      </div>
    );
  }

  return (
    <div>
      <Link href="/coproduce" className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> Co-production spaces
      </Link>

      <header className="mt-3">
        <p className="eyebrow flex items-center gap-2">
          Co-production space <span className="text-terracotta"><CoproMotif network={network} /></span>
          {space.archived_at && <span className="text-ink3">· Archived</span>}
        </p>
        <div className="flex items-start justify-between gap-3">
          <h1 className="font-display text-3xl sm:text-4xl mt-1 leading-tight">{space.title}</h1>
          {!space.myRole && <ReportButton targetKind="post" targetTable="copro_spaces" targetId={space.id} targetLabel="this space" />}
        </div>
        {space.myRole && <p className="text-sm text-ink3 mt-1">You're a {ROLE_LABEL[space.myRole].toLowerCase()}</p>}
      </header>

      {!space.myRole ? <NotAMember space={space} /> : (
        <>
          <nav className="mt-5 border-b border-line" aria-label="Space sections">
            <ScrollRow label="sections">
            <div className="flex w-max gap-1">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => choose(t)}
                aria-current={tab === t ? "page" : undefined}
                className={cn("px-3 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px", tab === t ? "border-terracotta text-ink" : "border-transparent text-ink3 hover:text-ink")}
              >
                {TAB_LABEL[t]}
              </button>
            ))}
            </div>
            </ScrollRow>
          </nav>
          <div className="mt-6">
            {tab === "overview" && <Overview space={space} onGo={choose} />}
            {tab === "discussions" && <DiscussionsTab space={space} openItemId={openItemId} />}
            {tab === "meetings" && <MeetingsTab space={space} />}
            {tab === "notes" && <NotesTab space={space} openItemId={openItemId} />}
            {tab === "documents" && <DocumentsTab space={space} openItemId={openItemId} />}
            {tab === "decisions" && <DecisionsTab space={space} openItemId={openItemId} />}
            {tab === "members" && <MembersTab space={space} />}
          </div>
        </>
      )}
    </div>
  );
}

function NotAMember({ space }: { space: CoproSpace }) {
  const request = useRequestCoproSpace();
  const cancel = useCancelCoproRequest();
  const respond = useRespondCoproRequest();
  const [message, setMessage] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); } catch (e: any) { setErr(e?.message ?? "Something went wrong."); }
  };

  return (
    <div className="mt-6 surface p-5 max-w-prose space-y-3">
      {space.purpose && <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{space.purpose}</p>}
      {space.myInvitationId ? (
        <>
          <p className="text-sm text-ink2">You've been invited to join this space.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => run(() => respond.mutateAsync({ requestId: space.myInvitationId!, accept: true }))}>Accept invitation</Button>
            <Button size="sm" variant="outline" onClick={() => run(() => respond.mutateAsync({ requestId: space.myInvitationId!, accept: false }))}>Decline</Button>
          </div>
        </>
      ) : space.myPendingRequestId ? (
        <>
          <p className="text-sm text-ink2">You've asked to join. A facilitator will look at your request.</p>
          <Button size="sm" variant="outline" onClick={() => run(() => cancel.mutateAsync({ requestId: space.myPendingRequestId! }))}>Cancel request</Button>
        </>
      ) : space.join_mode === "request" && !space.archived_at ? (
        <>
          <Field label="Why would you like to join? (optional)">
            <Textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
          </Field>
          <Button size="sm" disabled={request.isPending} onClick={() => run(() => request.mutateAsync({ spaceId: space.id, message }))}>Ask to join</Button>
        </>
      ) : (
        <p className="text-sm text-ink2">This space is invite-only.</p>
      )}
      {err && <p className="text-sm text-crisis">{err}</p>}
    </div>
  );
}

function Overview({ space, onGo }: { space: CoproSpace; onGo: (t: Tab, item?: string) => void }) {
  const { data: members = [] } = useCoproMembers(space.id);
  const { data: threads = [] } = useCoproThreads(space.id);
  const { data: docs = [] } = useCoproDocuments(space.id);
  const { data: decisions = [] } = useCoproDecisions(space.id);
  const { data: notes = [] } = useCoproNotes(space.id);
  const { data: meetings = [] } = useCoproMeetings(space.id);
  const nextMeeting = meetings.find((m) => m.status === "live" || (m.status === "scheduled" && new Date(m.scheduled_for).getTime() > Date.now() - 60 * 60_000));
  const { userId } = useSession();
  const canRespond = space.myRole === "facilitator" || space.myRole === "contributor";
  const awaiting = canRespond
    ? decisions.filter((d) => d.status === "open" && !d.responses.some((r) => r.user_id === userId))
    : [];
  const facilitators = members.filter((m) => m.role === "facilitator");
  const isFacilitator = space.myRole === "facilitator";
  const [editing, setEditing] = React.useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        {nextMeeting && (
          <button onClick={() => onGo("meetings")} className="w-full text-left rounded-lg border border-line bg-bone px-4 py-3 text-sm">
            <strong>{nextMeeting.status === "live" ? "Meeting live now: " : "Next meeting: "}{nextMeeting.title}</strong>
            <span className="block text-ink2">{nextMeeting.status === "live" ? "Join from the Meetings tab" : new Date(nextMeeting.scheduled_for).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
          </button>
        )}
        {awaiting.length > 0 && (
          <button onClick={() => onGo("decisions")} className="w-full text-left rounded-lg border border-ochre/40 bg-ochre/10 px-4 py-3 text-sm">
            <strong>{awaiting.length} {awaiting.length === 1 ? "decision needs" : "decisions need"} your response</strong>
            <span className="block text-ink2">{awaiting.map((d) => d.title).join(" · ")}</span>
          </button>
        )}
        <section className="surface p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-display text-xl">Purpose</h2>
            {isFacilitator && !editing && <button onClick={() => setEditing(true)} className="text-sm text-terracotta hover:underline">Edit</button>}
          </div>
          {editing ? <EditSpace space={space} onDone={() => setEditing(false)} /> : (
            <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-wrap text-ink2">{space.purpose || "No purpose written yet."}</p>
          )}
        </section>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl">Recent discussions</h2>
            <button onClick={() => onGo("discussions")} className="text-sm text-terracotta hover:underline">See all</button>
          </div>
          {threads.length === 0 ? <p className="mt-2 text-sm text-ink3">None yet.</p> : (
            <ul className="mt-2 surface divide-y divide-line">
              {threads.slice(0, 4).map((t) => (
                <li key={t.id}><button onClick={() => onGo("discussions", t.id)} className="w-full text-left px-4 py-2.5 text-sm hover:bg-ink/5"><strong>{t.title}</strong> <span className="text-ink3">· {t.alias} · {timeAgo(t.last_activity_at)}</span></button></li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl">Recent notes</h2>
            <button onClick={() => onGo("notes")} className="text-sm text-terracotta hover:underline">See all</button>
          </div>
          {notes.length === 0 ? <p className="mt-2 text-sm text-ink3">None yet.</p> : (
            <ul className="mt-2 surface divide-y divide-line">
              {notes.slice(0, 4).map((n) => (
                <li key={n.id}><button onClick={() => onGo("notes", n.id)} className="w-full text-left px-4 py-2.5 text-sm hover:bg-ink/5"><strong>{n.title}</strong> <span className="text-ink3">· edited {timeAgo(n.updated_at)}</span></button></li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl">Recent documents</h2>
            <button onClick={() => onGo("documents")} className="text-sm text-terracotta hover:underline">See all</button>
          </div>
          {docs.length === 0 ? <p className="mt-2 text-sm text-ink3">None yet.</p> : (
            <ul className="mt-2 surface divide-y divide-line">
              {docs.slice(0, 4).map((d) => (
                <li key={d.id}><button onClick={() => onGo("documents", d.id)} className="w-full text-left px-4 py-2.5 text-sm hover:bg-ink/5"><strong>{d.title}</strong> <span className="text-ink3">· v{d.current_version} · {timeAgo(d.updated_at)}</span></button></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="space-y-4">
        <div className="surface p-4">
          <p className="eyebrow">Facilitators</p>
          <ul className="mt-2 text-sm space-y-1">{facilitators.map((m) => <li key={m.user_id}>{m.alias}</li>)}</ul>
          <button onClick={() => onGo("members")} className="mt-3 text-sm text-terracotta hover:underline">{members.length} members</button>
        </div>
        <div className="surface p-4 text-sm text-ink2 space-y-2">
          <p className="eyebrow">Meetings</p>
          <p>Meetings happen in the Meetings tab: video with breakout rooms, the meeting's notes beside the video, and action items.</p>
        </div>
      </aside>
    </div>
  );
}

function EditSpace({ space, onDone }: { space: CoproSpace; onDone: () => void }) {
  const update = useUpdateCoproSpace();
  const [title, setTitle] = React.useState(space.title);
  const [purpose, setPurpose] = React.useState(space.purpose ?? "");
  const [visibility, setVisibility] = React.useState(space.visibility);
  const [joinMode, setJoinMode] = React.useState(space.join_mode);
  const [err, setErr] = React.useState<string | null>(null);

  async function save(extra: { archived_at?: string | null } = {}) {
    setErr(null);
    try {
      await update.mutateAsync({ id: space.id, patch: { title: title.trim(), purpose: purpose.trim() || null, visibility, join_mode: joinMode, ...extra } });
      onDone();
    } catch (e: any) { setErr(e?.message ?? "We couldn't save that."); }
  }

  return (
    <div className="mt-3 space-y-3">
      <Field label="Name"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></Field>
      <Field label="Purpose"><Textarea rows={4} value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={1000} /></Field>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-terracotta" checked={visibility === "listed"} onChange={(e) => setVisibility(e.target.checked ? "listed" : "unlisted")} /> Listed for the network</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-terracotta" checked={joinMode === "request"} onChange={(e) => setJoinMode(e.target.checked ? "request" : "invite")} /> People can ask to join</label>
      </div>
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex flex-wrap gap-2 justify-between">
        <Button size="sm" variant="outline" onClick={() => {
          if (space.archived_at || confirm("Archive this space? It becomes read-only and is no longer listed. You can restore it later.")) {
            save({ archived_at: space.archived_at ? null : new Date().toISOString() });
          }
        }}>{space.archived_at ? "Restore space" : "Archive space"}</Button>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={onDone}>Cancel</Button>
          <Button size="sm" onClick={() => save()} disabled={title.trim().length < 3 || update.isPending}>Save</Button>
        </div>
      </div>
    </div>
  );
}
