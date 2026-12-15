"use client";

import * as React from "react";
import Link from "next/link";
import { useSession } from "@/lib/hooks/useSession";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import {
  useModerationQueue,
  useSetReportStatus,
  useHideContent,
  type ModReport,
  type ReportStatus,
} from "@/lib/hooks/useModerationQueue";
import { useModerationAuditLog } from "@/lib/hooks/useModerationAuditLog";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { cn, timeAgo } from "@/lib/utils";
import { ReportTargetPreview } from "@/components/moderation/ReportTargetPreview";
import { CallControls } from "@/components/calls/CallControls";
import { useReportAuthor } from "@/lib/hooks/useReportAuthor";
import { useVideoMinutes, useVideoMinutesSince } from "@/lib/hooks/useCoproMeetings";
import { VIDEO_PLAN, minutesToGbp } from "@/lib/copro/video/plan";
import { Input } from "@/components/ui/Field";
import { useCarerSupporters, useSetCarerSupporter } from "@/lib/hooks/useCarerSupporters";
import { useDeleteRoomSuggestion, usePendingRoomSuggestions, useReviewedRoomSuggestions, useReviewRoomSuggestion, type RoomSuggestion } from "@/lib/hooks/useRoomSuggestions";
import { Textarea } from "@/components/ui/Field";

// Tables that mod_hide_content() supports. Used to decide whether to show
// the "Hide / Restore" button for a given report row.
const HIDEABLE_TABLES = new Set([
  "copro_spaces",
  "copro_threads",
  "copro_replies",
  "copro_documents",
  "copro_decisions",
  "copro_decision_responses",
  "copro_corroborations",
  "copro_links",
  "copro_notes",
  "copro_meetings",
  "copro_action_items",
  "posts",
  "post_comments",
  "profile_prompts",
  "profile_media",
  "media_comments",
  "prompt_comments",
  "discussion_posts",
]);

const SEVERITY_RANK = { crisis: 0, high: 1, normal: 2 } as const;

export default function ModerationPage() {
  const { loading: sessionLoading, userId } = useSession();
  const isModerator = useIsModerator();
  const [activeTab, setActiveTab] = React.useState<ReportStatus>("open");

  // Gate the page before we even fire the queue query
  if (sessionLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="py-20 text-center">
        <p className="font-display text-xl">You need to sign in.</p>
        <Link href="/signin" className="mt-3 inline-block text-terracotta hover:underline">Sign in</Link>
      </div>
    );
  }

  if (!isModerator) {
    return (
      <div className="py-16 max-w-md mx-auto text-center">
        <div className="inline-flex items-center justify-center h-14 w-14 rounded-full bg-line text-ink3">
          <Icon name="shield" size={28} />
        </div>
        <h1 className="font-display text-2xl mt-4">Moderators only.</h1>
        <p className="mt-2 text-ink2 text-sm">
          This area is reserved for the people responsible for keeping
          Cultural Therapy safe. If you think you should have access, talk to
          the team.
        </p>
        <Link
          href="/home"
          className="mt-5 inline-block text-terracotta hover:underline text-sm"
        >
          ← Back home
        </Link>
      </div>
    );
  }

  return <ModerationQueue activeTab={activeTab} setActiveTab={setActiveTab} />;
}

function ModerationQueue({
  activeTab,
  setActiveTab,
}: {
  activeTab: ReportStatus;
  setActiveTab: (t: ReportStatus) => void;
}) {
  const { data: reports = [], isLoading, error } = useModerationQueue();
  const { data: audit = [] } = useModerationAuditLog(30);

  const counts: Record<ReportStatus, number> = {
    open:      reports.filter((r) => r.status === "open").length,
    triaged:   reports.filter((r) => r.status === "triaged").length,
    actioned:  reports.filter((r) => r.status === "actioned").length,
    dismissed: reports.filter((r) => r.status === "dismissed").length,
  };

  const filtered = reports
    .filter((r) => r.status === activeTab)
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

  return (
    <div>
      <header>
        <p className="eyebrow flex items-center gap-2">
          Moderation queue · gated
          <span className="rounded-pill bg-crisis text-bone px-2 py-0.5 text-[10px] font-mono">SLA 15M</span>
        </p>
        <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-tight max-w-[24ch]">
          The work that keeps this place safe.
        </h1>
        <p className="text-ink2 mt-2 max-w-prose">
          Reports route here. Crisis severity pages on-call moderators within
          15 minutes. Every action is written to the audit log below.
        </p>
      </header>

      <RoomSuggestionsCard />
      <VideoMinutesCard />
      <CarerSupportersCard />

      <div className="mt-6 flex flex-wrap gap-2">
        {(["open", "triaged", "actioned", "dismissed"] as ReportStatus[]).map((tab) => (
          <Chip
            key={tab}
            as="button"
            active={activeTab === tab}
            onClick={() => setActiveTab(tab)}
          >
            {tab[0].toUpperCase() + tab.slice(1)} · {counts[tab]}
          </Chip>
        ))}
      </div>

      {error ? (
        <div className="mt-5 surface p-6 text-center">
          <p className="text-crisis text-sm">
            Couldn't load reports: {(error as Error).message}
          </p>
        </div>
      ) : isLoading ? (
        <div className="mt-5 surface p-6 text-center">
          <div className="inline-block h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-5 surface p-8 text-center">
          <p className="text-ink2 text-sm">
            Nothing in the <strong>{activeTab}</strong> tab.
            {activeTab === "open" ? " Quiet day — well done team." : ""}
          </p>
        </div>
      ) : (
        <ul className="mt-5 surface divide-y divide-line">
          {filtered.map((r) => (
            <ReportRow key={r.id} r={r} />
          ))}
        </ul>
      )}

      <section className="mt-10">
        <h2 className="font-display text-2xl">Recent actions</h2>
        <p className="text-ink3 text-sm mt-1">
          Audit trail. Every status change and content hide is logged here.
        </p>
        {audit.length === 0 ? (
          <div className="mt-3 surface p-4 text-center text-sm text-ink3">
            No actions yet.
          </div>
        ) : (
          <ul className="mt-3 surface divide-y divide-line">
            {audit.map((a) => (
              <li key={a.id} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                <Avatar
                  name={a.actor?.alias ?? "Mod"}
                  src={a.actor?.avatar_url}
                  size={28}
                />
                <div className="flex-1 min-w-0">
                  <strong className="text-ink">{a.actor?.alias ?? "Moderator"}</strong>{" "}
                  <span className="text-ink2">{formatAction(a.action)}</span>
                  {a.target_kind && (
                    <span className="text-ink3 text-xs ml-1.5">
                      ({a.target_kind})
                    </span>
                  )}
                </div>
                <span className="text-xs text-ink3 whitespace-nowrap">{timeAgo(a.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatAction(action: string): string {
  if (action.startsWith("report_status_")) {
    const s = action.replace("report_status_", "");
    return `marked a report as ${s}`;
  }
  if (action === "content_hidden") return "hid content";
  if (action === "content_restored") return "restored content";
  if (action === "room_suggestion_approved") return "approved a suggested discussion room";
  if (action === "room_suggestion_declined") return "declined a suggested discussion room";
  if (action === "room_suggestion_deleted") return "deleted a suggested discussion room";
  return action.replace(/_/g, " ");
}

function ReportRow({ r }: { r: ModReport }) {
  const setStatus = useSetReportStatus();
  const hideContent = useHideContent();
  const { data: author } = useReportAuthor(r.target_table, r.target_id, r.subject_user_id);

  const canHide =
    r.target_table != null && HIDEABLE_TABLES.has(r.target_table) && r.target_id != null;
  // Don't try to call the same person twice if reporter == author
  const reporterIsAuthor = author?.id != null && author.id === r.reporter_id;

  const sevClass =
    r.severity === "crisis"
      ? "bg-crisis text-bone"
      : r.severity === "high"
      ? "bg-ochre text-bone"
      : "bg-line text-ink2";

  const targetHref = canonicalHrefFor(r);

  async function transition(to: ReportStatus) {
    try { await setStatus.mutateAsync({ reportId: r.id, status: to }); }
    catch (e: any) { alert(e?.message ?? "Couldn't update report."); }
  }

  async function hideOrRestore(hide: boolean) {
    if (!r.target_table || !r.target_id) return;
    try {
      await hideContent.mutateAsync({ table: r.target_table, rowId: r.target_id, hide });
      // Mark the report as actioned the first time we hide something
      if (hide && r.status === "open") await setStatus.mutateAsync({ reportId: r.id, status: "actioned" });
    } catch (e: any) { alert(e?.message ?? "Couldn't update content."); }
  }

  return (
    <li className="px-4 py-4 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill text-[11px] font-mono uppercase tracking-wider w-fit ${sevClass}`}>
          <Icon name="shield" size={12} /> {r.severity}
        </span>

        <div className="flex-1 min-w-0">
          <p className="text-sm">
            <strong className="text-ink">{r.reporter?.alias ?? "A member"}</strong>
            {" "}reported a{" "}
            <span className="font-mono uppercase text-xs">{r.target_kind}</span>
            {r.target_table && (
              <span className="text-ink3 text-xs ml-1.5">
                ({r.target_table})
              </span>
            )}
          </p>
          <p className="text-xs text-ink3 mt-0.5">
            Reason: <span className="font-mono uppercase">{r.reason}</span>
            {" · "}{timeAgo(r.created_at)}
          </p>
          {r.notes && (
            <p className="mt-1.5 text-sm text-ink2 italic border-l-2 border-line pl-2">
              {r.notes}
            </p>
          )}

          <ReportTargetPreview targetTable={r.target_table} targetId={r.target_id} reportId={r.id} />
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {targetHref && (
            <a href={targetHref} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline">Open ↗</Button>
            </a>
          )}
          {canHide && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => hideOrRestore(true)}
              disabled={hideContent.isPending || setStatus.isPending}
            >
              Hide
            </Button>
          )}
          {canHide && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => hideOrRestore(false)}
              disabled={hideContent.isPending}
            >
              Restore
            </Button>
          )}
        </div>
      </div>

      {/* Status transition row */}
      <div className="flex flex-wrap gap-1.5 pl-1">
        {(["open", "triaged", "actioned", "dismissed"] as ReportStatus[]).map((s) => (
          <button
            key={s}
            onClick={() => transition(s)}
            disabled={setStatus.isPending || r.status === s}
            className={`text-xs px-2.5 py-1 rounded-md border transition ${
              r.status === s
                ? "border-ink bg-ink text-bone cursor-default"
                : "border-line text-ink3 hover:border-ink hover:text-ink"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Call controls — start a voice or video call with the author of
          the reported content and / or the reporter. Hidden if we don't
          have a clear author or if the report is already dismissed. */}
      {r.status !== "dismissed" && (author || r.reporter_id) && (
        <div className="pl-1 flex flex-wrap gap-4 pt-2 border-t border-line">
          {author && (
            <CallControls
              recipientId={author.id}
              recipientAlias={author.alias}
              reportId={r.id}
              label={reporterIsAuthor ? "Call author / reporter" : "Call author"}
            />
          )}
          {r.reporter_id && !reporterIsAuthor && (
            <CallControls
              recipientId={r.reporter_id}
              recipientAlias={r.reporter?.alias}
              reportId={r.id}
              label="Call reporter"
            />
          )}
        </div>
      )}
    </li>
  );
}

/** Best-effort canonical URL for the reported target so the moderator can
 *  click straight through. Returns null if we don't have a sensible route. */
function canonicalHrefFor(r: ModReport): string | null {
  if (r.target_kind === "profile") return `/profile/${r.target_id}`;
  if (r.target_table === "discussion_posts") return `/discussions/${r.target_id}`;
  if (r.target_table === "copro_spaces") return `/coproduce/${r.target_id}`;
  // Conversations: moderators read the copy saved with the report (shown in
  // the preview); they can't open the conversation itself
  if (r.target_table === "dm_threads") return null;
  // For wall posts / comments / media / prompts we don't have direct deep
  // links to a single row yet. The reporter's notes + the audit trail give
  // enough context to track them down.
  return null;
}

/**
 * Co-production video use, for moderators only. Shows how much of the video
 * account's free credits have been used (estimated from our attendance
 * records) and this month's minutes. See lib/copro/video/plan.ts.
 */
// Moderators appoint Carer Supporters (migration 047). Today the role lets a
// carer start carers co-production spaces; the Academy carers track will
// lead to the same role later.
function CarerSupportersCard() {
  const [query, setQuery] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);
  const { data: rows = [], isLoading } = useCarerSupporters(debounced);
  const set = useSetCarerSupporter();
  const [err, setErr] = React.useState<string | null>(null);
  const searching = debounced.trim().length > 0;

  async function toggle(id: string, alias: string, on: boolean) {
    setErr(null);
    const ask = on
      ? `Make ${alias} a Carer Supporter? They'll be able to start carers co-production spaces.`
      : `Remove ${alias} as a Carer Supporter? Spaces they already started stay as they are.`;
    if (!confirm(ask)) return;
    try { await set.mutateAsync({ userId: id, on }); }
    catch (e: any) { setErr(e?.message ?? "That didn't work. Please try again."); }
  }

  return (
    <section className="mt-4 surface p-4 text-sm space-y-3">
      <div>
        <span className="eyebrow">Carer Supporters</span>
        <p className="text-ink2 mt-1">Carers you appoint can start carers co-production spaces. Every change is written to the audit log.</p>
      </div>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a carer by username"
        aria-label="Find a carer by username"
        maxLength={60}
      />
      {err && <p className="text-crisis">{err}</p>}
      {isLoading ? (
        <p className="text-ink3">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-ink3">{searching ? "No carers with that username." : "No Carer Supporters yet. Search for a carer to appoint one."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const alias = r.alias ?? "Member";
            return (
              <li key={r.id} className="py-2 flex items-center justify-between gap-3">
                <Link href={`/profile/${r.id}`} className="flex items-center gap-2 min-w-0">
                  <Avatar name={alias} src={r.avatar_url ?? undefined} size={28} />
                  <span className="truncate">{alias}</span>
                  {r.is_carer_supporter && <Chip className="border-forest text-forest">Carer Supporter</Chip>}
                </Link>
                <Button
                  size="sm"
                  variant={r.is_carer_supporter ? "outline" : "secondary"}
                  disabled={set.isPending}
                  onClick={() => toggle(r.id, alias, !r.is_carer_supporter)}
                >
                  {r.is_carer_supporter ? "Remove" : "Make Carer Supporter"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function VideoMinutesCard() {
  const { data: rows = [] } = useVideoMinutes(true);
  const { data: months = [], isLoading } = useVideoMinutesSince(VIDEO_PLAN.startedOn, true);
  const thisMonth = rows.reduce((n, r) => n + r.participant_minutes, 0);
  const label: Record<string, string> = { lived_experience: "Lived experience", carers: "Carers", moderator_calls: "Moderator calls" };

  const usedMinutes = months.reduce((n, m) => n + m.minutes, 0);
  const usedGbp = minutesToGbp(usedMinutes);
  const pct = Math.min(100, (usedGbp / VIDEO_PLAN.credits) * 100);
  const leftMinutes = Math.max(0, Math.floor((VIDEO_PLAN.credits - usedGbp) / VIDEO_PLAN.gbpPerMinute));
  const level = pct >= 100 ? "out" : pct >= 75 ? "low" : "ok";
  const gbp = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP" });
  const ends = new Date(VIDEO_PLAN.endsOn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <section className="mt-6 surface p-4 text-sm space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="eyebrow">Video meetings · {VIDEO_PLAN.name}</span>
        <a href={VIDEO_PLAN.usageUrl} target="_blank" rel="noreferrer" className="text-terracotta underline text-xs">Exact usage on Zoom</a>
      </div>

      <div>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <strong className="text-lg">{isLoading ? "…" : `${gbp(usedGbp)} of ${gbp(VIDEO_PLAN.credits)}`}</strong>
          <span className="text-ink2">free credits used (estimate)</span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-line overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Free video credits used">
          <div className={cn("h-full", level === "out" ? "bg-crisis" : level === "low" ? "bg-ochre" : "bg-forest")} style={{ width: `${pct}%` }} />
        </div>
        <p className={cn("mt-2", level === "out" ? "text-crisis" : level === "low" ? "text-ochre" : "text-ink3")}>
          {level === "out"
            ? "The free credits are probably used up, so meetings may stop connecting. Check Zoom, and move to Pay as you go when you're ready."
            : `About ${leftMinutes.toLocaleString("en-GB")} participant-minutes left${level === "low" ? ". Running low: plan the move to Pay as you go." : "."}`}
          {" "}The free trial ends on {ends}.
        </p>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-t border-line pt-3">
        <span className="text-ink2">This month:</span>
        <strong>{thisMonth.toLocaleString("en-GB")} participant-minutes ({gbp(minutesToGbp(thisMonth))})</strong>
        {rows.map((r) => <span key={r.network} className="text-ink2">{label[r.network] ?? r.network}: {r.participant_minutes.toLocaleString("en-GB")}</span>)}
        {thisMonth > VIDEO_PLAN.livekitMonthlyMinutes && (
          <span className="text-ochre">Over {VIDEO_PLAN.livekitMonthlyMinutes.toLocaleString("en-GB")} a month: switching to LiveKit would now be cheaper.</span>
        )}
      </div>
      <p className="text-xs text-ink3">
        Counted from who joined and left each meeting. 10 people in a 1-hour meeting is 600 participant-minutes ({gbp(minutesToGbp(600))}).
      </p>
    </section>
  );
}

// Members suggest discussion rooms (migration 048); moderators approve,
// optionally tidying the name, description and type first, or decline with
// a note. Approving creates the room in the member's network.
function RoomSuggestionsCard() {
  const { data: pending = [], isLoading } = usePendingRoomSuggestions();
  const [showReviewed, setShowReviewed] = React.useState(false);
  return (
    <section className="mt-6 surface p-4 text-sm space-y-3">
      <div className="flex items-center gap-2">
        <span className="eyebrow">Suggested discussion rooms</span>
        {pending.length > 0 && (
          <span className="rounded-pill bg-terracotta text-bone px-2 py-0.5 text-[10px] font-mono">{pending.length} waiting</span>
        )}
      </div>
      {isLoading ? (
        <p className="text-ink3">Loading…</p>
      ) : pending.length === 0 ? (
        <p className="text-ink3">No suggestions waiting.</p>
      ) : (
        <ul className="space-y-3">
          {pending.map((s) => <RoomSuggestionRow key={s.id} s={s} />)}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setShowReviewed((v) => !v)}
        aria-expanded={showReviewed}
        className="text-xs text-ink2 underline underline-offset-2 py-1"
      >
        {showReviewed ? "Hide reviewed suggestions" : "Show reviewed suggestions"}
      </button>
      {showReviewed && <ReviewedRoomSuggestions />}
    </section>
  );
}

function ReviewedRoomSuggestions() {
  const { data: rows = [], isLoading } = useReviewedRoomSuggestions();
  const del = useDeleteRoomSuggestion();
  const [err, setErr] = React.useState<string | null>(null);
  async function remove(s: RoomSuggestion) {
    const extra = s.status === "approved" ? " The room it created stays open." : "";
    if (!window.confirm(`Delete the suggestion "${s.title}" and its notifications? This can't be undone.${extra}`)) return;
    setErr(null);
    try { await del.mutateAsync(s.id); }
    catch (e: any) { setErr(e?.message ?? "That didn't work. Please try again."); }
  }
  if (isLoading) return <p className="text-ink3">Loading…</p>;
  if (!rows.length) return <p className="text-ink3">Nothing reviewed yet.</p>;
  return (
    <div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {rows.map((s) => (
          <li key={s.id} className="p-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-ink truncate">{s.title}</p>
              <p className="text-xs text-ink3">
                {s.status === "approved" ? "Approved" : "Declined"} · {s.author?.alias ?? "A member"} · {s.network === "carers" ? "Carers" : "Lived experience"} · {timeAgo(s.reviewed_at ?? s.created_at)}
              </p>
              {s.review_note && <p className="text-xs text-ink2 mt-0.5">Note: {s.review_note}</p>}
            </div>
            <button
              type="button"
              onClick={() => remove(s)}
              disabled={del.isPending}
              className="shrink-0 text-xs text-crisis underline underline-offset-2 py-1"
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="mt-2 text-crisis">{err}</p>}
    </div>
  );
}

function RoomSuggestionRow({ s }: { s: RoomSuggestion }) {
  const review = useReviewRoomSuggestion();
  const [title, setTitle] = React.useState(s.title);
  const [blurb, setBlurb] = React.useState(s.blurb ?? "");
  const [isChat, setIsChat] = React.useState(s.is_chat);
  const [note, setNote] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  const del = useDeleteRoomSuggestion();
  async function remove() {
    if (!window.confirm(`Delete the suggestion "${s.title}" without reviewing it? The member won't be told. Use this for tests or spam; to say no, use Decline.`)) return;
    setErr(null);
    try { await del.mutateAsync(s.id); }
    catch (e: any) { setErr(e?.message ?? "That didn't work. Please try again."); }
  }

  async function decide(approve: boolean) {
    setErr(null);
    try {
      await review.mutateAsync({ id: s.id, approve, note: note.trim(), title: title.trim(), blurb: blurb.trim(), isChat });
    } catch (e: any) {
      setErr(e?.message ?? "That didn't work. Please try again.");
    }
  }

  return (
    <li className="rounded-lg border border-line p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink3">
        <Avatar name={s.author?.alias ?? "Member"} src={s.author?.avatar_url} size={20} />
        <span>{s.author?.alias ?? "A member"} · {timeAgo(s.created_at)}</span>
        <Chip className={s.network === "carers" ? "border-forest text-forest" : ""}>{s.network === "carers" ? "Carers" : "Lived experience"}</Chip>
      </div>
      <p className="text-ink2"><span className="text-ink3">Why: </span>{s.reason}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs text-ink3">Room name</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
        </label>
        <label className="block">
          <span className="text-xs text-ink3">One line about it</span>
          <Input value={blurb} onChange={(e) => setBlurb(e.target.value)} maxLength={140} />
        </label>
      </div>
      <div className="flex gap-2" role="radiogroup" aria-label="Type of room">
        {[false, true].map((c) => (
          <Chip key={String(c)} as="button" active={isChat === c} onClick={() => setIsChat(c)}>
            {c ? "Live chat room" : "Topic room"}
          </Chip>
        ))}
      </div>
      <label className="block">
        <span className="text-xs text-ink3">Note to the member (optional, shown to them)</span>
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </label>
      {err && <p className="text-crisis">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => decide(true)} disabled={review.isPending || title.trim().length < 3}>Approve and open room</Button>
        <Button size="sm" variant="outline" onClick={() => decide(false)} disabled={review.isPending}>Decline</Button>
        <button type="button" onClick={remove} disabled={del.isPending} className="ml-auto text-xs text-crisis underline underline-offset-2 py-1">
          Delete
        </button>
      </div>
    </li>
  );
}
