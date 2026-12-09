"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { cn, timeAgo } from "@/lib/utils";
import { useSession } from "@/lib/hooks/useSession";
import { useCoproMembers, type CoproSpace } from "@/lib/hooks/useCopro";
import { useCoproNotes, useCreateCoproNote } from "@/lib/hooks/useCoproNotes";
import {
  useCoproMeetings, useScheduleMeeting, useSetMeetingStatus, useDeleteMeeting, meetingJoinable,
  useActionItems, useAddActionItem, useUpdateActionItem, useDeleteActionItem,
  type CoproMeeting,
} from "@/lib/hooks/useCoproMeetings";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function MeetingsTab({ space }: { space: CoproSpace }) {
  const { data: meetings = [], isLoading } = useCoproMeetings(space.id);
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  // null = form closed; "now" = start straight away; "later" = pick a time
  const [scheduling, setScheduling] = React.useState<null | "now" | "later">(null);

  const now = Date.now();
  const upcoming = meetings.filter((m) => m.status === "live" || (m.status === "scheduled" && new Date(m.scheduled_for).getTime() + m.duration_minutes * 60_000 > now - 60 * 60_000));
  const past = meetings.filter((m) => !upcoming.includes(m)).reverse();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-ink2 max-w-prose">
          Video meetings happen right here in the space. Cameras start on and microphones start off, with a preview first.
          Meetings aren't recorded.
        </p>
        {canWrite && !scheduling && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setScheduling("now")}><Icon name="plus" size={14} /> Start a meeting now</Button>
            <Button size="sm" variant="outline" onClick={() => setScheduling("later")}>Schedule for later</Button>
          </div>
        )}
      </div>
      {scheduling && <ScheduleForm key={scheduling} space={space} initialWhen={scheduling} onDone={() => setScheduling(null)} />}

      <section>
        <h3 className="font-display text-xl">Upcoming</h3>
        {isLoading ? <p className="mt-2 text-sm text-ink3">Loading…</p> : upcoming.length === 0 ? (
          <p className="mt-2 text-sm text-ink3">No meetings scheduled.</p>
        ) : (
          <ul className="mt-2 space-y-3">{upcoming.map((m) => <MeetingCard key={m.id} space={space} m={m} />)}</ul>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <h3 className="font-display text-xl">Past meetings</h3>
          <ul className="mt-2 space-y-3">{past.map((m) => <MeetingCard key={m.id} space={space} m={m} />)}</ul>
        </section>
      )}

      <ActionItems space={space} meetings={meetings} canWrite={canWrite} />
    </div>
  );
}

function MeetingCard({ space, m }: { space: CoproSpace; m: CoproMeeting }) {
  const { userId } = useSession();
  const setStatus = useSetMeetingStatus();
  const del = useDeleteMeeting();
  const canManage = m.created_by === userId || space.myRole === "facilitator";
  const joinable = meetingJoinable(m);
  const label = m.status === "live" ? "Live now" : m.status === "ended" ? "Ended" : m.status === "cancelled" ? "Cancelled" : fmt(m.scheduled_for);

  return (
    <li className={cn("surface p-4", m.status === "live" && "border-forest")}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="min-w-0">
          <p className={cn("eyebrow", m.status === "live" && "text-forest")}>{label}{m.status === "scheduled" ? ` · ${m.duration_minutes} min` : ""}</p>
          <strong className="block text-ink text-lg truncate">{m.title}</strong>
          {m.description && <p className="text-sm text-ink2 mt-0.5 line-clamp-2">{m.description}</p>}
          <p className="text-xs text-ink3 mt-1">Organised by {m.alias}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {joinable && (
            <Link href={`/coproduce/${space.id}/meeting/${m.id}`}>
              <Button size="sm">{m.status === "live" ? "Join now" : "Join"}</Button>
            </Link>
          )}
          {m.agenda_note_id && (
            <Link href={`/coproduce/${space.id}?tab=notes&item=${m.agenda_note_id}`} className="text-sm text-terracotta hover:underline">Meeting notes</Link>
          )}
          {canManage && m.status === "scheduled" && (
            <button className="text-xs text-ink3 hover:text-crisis" onClick={() => {
              if (confirm("Cancel this meeting? Members will see it as cancelled.")) setStatus.mutate({ id: m.id, status: "cancelled" });
            }}>Cancel</button>
          )}
          {canManage && (m.status === "cancelled" || m.status === "ended") && (
            <button className="text-xs text-ink3 hover:text-crisis" onClick={() => { if (confirm("Delete this meeting from the list?")) del.mutate({ id: m.id }); }}>Delete</button>
          )}
          {m.created_by !== userId && <ReportButton targetKind="post" targetTable="copro_meetings" targetId={m.id} targetLabel="this meeting" />}
        </div>
      </div>
    </li>
  );
}

function ScheduleForm({ space, initialWhen, onDone }: { space: CoproSpace; initialWhen: "now" | "later"; onDone: () => void }) {
  const router = useRouter();
  const schedule = useScheduleMeeting();
  const [when, setWhen] = React.useState<"now" | "later">(initialWhen);
  const createNote = useCreateCoproNote();
  const { data: notes = [] } = useCoproNotes(space.id);
  const tomorrow = new Date(Date.now() + 86_400_000);
  const [title, setTitle] = React.useState(initialWhen === "now" ? "Meeting now" : "");
  const [description, setDescription] = React.useState("");
  const [date, setDate] = React.useState(tomorrow.toISOString().slice(0, 10));
  const [time, setTime] = React.useState("18:00");
  const [duration, setDuration] = React.useState(60);
  const [agenda, setAgenda] = React.useState<string>("new");
  const [err, setErr] = React.useState<string | null>(null);
  const busy = schedule.isPending || createNote.isPending;

  async function save() {
    setErr(null);
    const startNow = when === "now";
    const start = startNow ? new Date() : new Date(`${date}T${time}`);
    if (isNaN(start.getTime())) { setErr("Please choose a date and time."); return; }
    try {
      let agendaId: string | null = null;
      if (agenda === "new") agendaId = await createNote.mutateAsync({ spaceId: space.id, title: `${title.trim()}: notes` });
      else if (agenda) agendaId = agenda;
      const meetingId = await schedule.mutateAsync({
        spaceId: space.id, title, description, scheduledFor: start.toISOString(),
        durationMinutes: duration, agendaNoteId: agendaId,
      });
      // Starting now: go straight to the meeting (camera preview first)
      if (startNow && meetingId) { router.push(`/coproduce/${space.id}/meeting/${meetingId}`); return; }
      onDone();
    } catch (e: any) { setErr(e?.message ?? "We couldn't schedule the meeting."); }
  }

  return (
    <div className="surface p-4 space-y-3">
      <Field label="Meeting title"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="e.g. Shaping chapter 2 together" /></Field>
      <div role="radiogroup" aria-label="When" className="inline-flex rounded-pill border border-line p-0.5">
        {(["now", "later"] as const).map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={when === w}
            onClick={() => setWhen(w)}
            className={cn("px-4 py-1.5 text-sm rounded-pill", when === w ? "bg-ink text-bone" : "text-ink2 hover:text-ink")}
          >
            {w === "now" ? "Now" : "Later"}
          </button>
        ))}
      </div>
      <div className={cn("grid gap-3", when === "later" ? "sm:grid-cols-3" : "max-w-xs")}>
        {when === "later" && (
          <>
            <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Start time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          </>
        )}
        <Field label="Length">
          <Select value={String(duration)} onChange={(e) => setDuration(Number(e.target.value))}>
            {[30, 45, 60, 90, 120].map((d) => <option key={d} value={d}>{d} minutes</option>)}
          </Select>
        </Field>
      </div>
      <Field label="What's it for? (optional)"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></Field>
      <Field label="Notes for this meeting" hint="Shown beside the video so everyone can write them together">
        <Select value={agenda} onChange={(e) => setAgenda(e.target.value)}>
          <option value="new">Create a new notes page</option>
          <option value="">No notes page</option>
          {notes.map((n) => <option key={n.id} value={n.id}>Use: {n.title}</option>)}
        </Select>
      </Field>
      <p className="text-xs text-ink3">
        {when === "now" ? "Members of the space will be notified and can join straight away. You'll go to the meeting next." : "Members of the space will be notified."}
      </p>
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onDone}>Cancel</Button>
        <Button size="sm" onClick={save} disabled={title.trim().length < 3 || busy}>{busy ? (when === "now" ? "Starting…" : "Scheduling…") : (when === "now" ? "Start meeting" : "Schedule")}</Button>
      </div>
    </div>
  );
}

export function ActionItems({ space, meetings, canWrite, meetingId }: {
  space: CoproSpace; meetings: CoproMeeting[]; canWrite: boolean; meetingId?: string;
}) {
  const { userId } = useSession();
  const { data: all = [] } = useActionItems(space.id);
  const { data: members = [] } = useCoproMembers(space.id);
  const add = useAddActionItem();
  const update = useUpdateActionItem();
  const del = useDeleteActionItem();
  const [title, setTitle] = React.useState("");
  const [owner, setOwner] = React.useState("");
  const [due, setDue] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const items = meetingId ? all.filter((a) => a.meeting_id === meetingId) : all;
  const meetingTitle = (id: string | null) => meetings.find((m) => m.id === id)?.title;

  async function save() {
    setErr(null);
    try {
      await add.mutateAsync({ spaceId: space.id, title, ownerId: owner || null, dueDate: due || null, meetingId: meetingId ?? null });
      setTitle(""); setOwner(""); setDue("");
    } catch (e: any) { setErr(e?.message ?? "We couldn't add that."); }
  }

  return (
    <section>
      <h3 className="font-display text-xl">Action items</h3>
      {items.length === 0 ? <p className="mt-2 text-sm text-ink3">Nothing to do yet.</p> : (
        <ul className="mt-2 surface divide-y divide-line">
          {items.map((a) => {
            const canTick = canWrite || a.owner_id === userId;
            return (
              <li key={a.id} className="px-4 py-2.5 flex items-start gap-3">
                <input type="checkbox" className="mt-1 accent-terracotta" checked={a.done} disabled={!canTick}
                  aria-label={`Mark "${a.title}" ${a.done ? "not done" : "done"}`}
                  onChange={(e) => update.mutate({ spaceId: space.id, id: a.id, patch: { done: e.target.checked } })} />
                <span className="flex-1 min-w-0">
                  <span className={cn("block text-sm", a.done && "line-through text-ink3")}>{a.title}</span>
                  <span className="block text-xs text-ink3">
                    {a.ownerAlias ? `For ${a.ownerAlias}` : "Not assigned"}
                    {a.due_date ? ` · by ${new Date(a.due_date).toLocaleDateString("en-GB")}` : ""}
                    {!meetingId && a.meeting_id && meetingTitle(a.meeting_id) ? ` · from "${meetingTitle(a.meeting_id)}"` : ""}
                    {` · added ${timeAgo(a.created_at)}`}
                  </span>
                </span>
                {(a.created_by === userId || space.myRole === "facilitator") && (
                  <button className="text-xs text-ink3 hover:text-crisis" onClick={() => del.mutate({ spaceId: space.id, id: a.id })}>Remove</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canWrite && (
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_150px_auto] items-end">
          <Field label="New action"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="What needs doing?" /></Field>
          <Field label="Who">
            <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Not assigned</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.alias}</option>)}
            </Select>
          </Field>
          <Field label="By (optional)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Button size="sm" onClick={save} disabled={!title.trim() || add.isPending}>Add</Button>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-crisis">{err}</p>}
    </section>
  );
}
