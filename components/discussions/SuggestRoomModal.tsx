"use client";
// Members suggest a new discussion room. A moderator approves it before it
// opens; the explanation comes from lib/roomSuggestions.ts (team wording).

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { cn, timeAgo } from "@/lib/utils";
import { ROOM_SUGGESTION_INTRO as INTRO } from "@/lib/roomSuggestions";
import { useDeleteRoomSuggestion, useMyRoomSuggestions, useSuggestRoom } from "@/lib/hooks/useRoomSuggestions";
import type { NetworkKind } from "@/lib/networks";

const NETWORK_NAME: Record<NetworkKind, string> = {
  lived_experience: "lived experience network",
  carers: "carers network",
};

export function SuggestRoomModal({ open, onClose, network }: { open: boolean; onClose: () => void; network: NetworkKind }) {
  const suggest = useSuggestRoom();
  const { data: mine = [] } = useMyRoomSuggestions();
  const [title, setTitle] = React.useState("");
  const [blurb, setBlurb] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [isChat, setIsChat] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const pending = mine.filter((s) => s.status === "pending").length;
  const canSend = title.trim().length >= 3 && reason.trim().length >= 10 && !suggest.isPending;

  function reset() {
    setTitle(""); setBlurb(""); setReason(""); setIsChat(false); setErr(null); setSent(false);
  }
  function close() { reset(); onClose(); }

  async function send() {
    setErr(null);
    try {
      await suggest.mutateAsync({ network, title: title.trim(), blurb: blurb.trim(), reason: reason.trim(), isChat });
      setSent(true);
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't send your suggestion. Please try again.");
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Suggest a new room"
      footer={sent ? (
        <div className="flex justify-end"><Button size="sm" onClick={close}>Done</Button></div>
      ) : (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={close}>Cancel</Button>
          <Button size="sm" onClick={send} disabled={!canSend || pending >= 3}>
            {suggest.isPending ? "Sending…" : "Send to moderators"}
          </Button>
        </div>
      )}
    >
      {sent ? (
        <div className="space-y-2">
          <p className="font-display text-xl">Thank you. Your suggestion has gone to the moderators.</p>
          <ul className="list-disc pl-5 text-sm text-ink2 space-y-1">
            {INTRO.next.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          <section className="rounded-lg bg-parchment/70 border border-line p-3 text-sm">
            <p className="font-medium text-ink">{INTRO.heading}</p>
            {INTRO.paragraphs.map((t) => <p key={t} className="mt-1 text-ink2">{t}</p>)}
            <ul className="mt-2 list-disc pl-5 text-ink2 space-y-1">
              {INTRO.reasons.map((t) => <li key={t}>{t}</li>)}
            </ul>
            <p className="mt-3 font-medium text-ink">What happens next</p>
            <ul className="mt-1 list-disc pl-5 text-ink2 space-y-1">
              {INTRO.next.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </section>

          <p className="text-xs text-ink3">This room would be for the {NETWORK_NAME[network]}.</p>

          <Field label="Room name">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="e.g. Work & money" />
          </Field>
          <Field label="One line about it (optional)">
            <Input value={blurb} onChange={(e) => setBlurb(e.target.value)} maxLength={140} placeholder="e.g. Jobs, benefits and keeping afloat." />
          </Field>
          <Field label="Why would this room help?" hint="What would people talk about, and why doesn't an existing room cover it?">
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
          </Field>
          <fieldset>
            <legend className="text-sm font-medium text-ink">Type of room</legend>
            <div role="radiogroup" className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {[
                { chat: false, label: "Topic room", desc: "People start threads and reply over time." },
                { chat: true, label: "Live chat room", desc: "One running conversation, like a group chat." },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  role="radio"
                  aria-checked={isChat === o.chat}
                  onClick={() => setIsChat(o.chat)}
                  className={cn("text-left rounded-lg border p-3 text-sm", isChat === o.chat ? "border-ink bg-bone" : "border-line hover:border-ink3")}
                >
                  <span className="font-medium text-ink">{o.label}</span>
                  <span className="block text-ink3 text-xs mt-0.5">{o.desc}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {pending >= 3 && <p className="text-sm text-crisis">You already have 3 suggestions waiting. Please wait for those to be reviewed.</p>}
          {err && <p className="text-sm text-crisis">{err}</p>}
        </div>
      )}
    </Modal>
  );
}

/** A member's own suggestions and what happened to them. */
export function MyRoomSuggestions() {
  const { data: mine = [] } = useMyRoomSuggestions();
  const del = useDeleteRoomSuggestion();
  const [err, setErr] = React.useState<string | null>(null);
  if (!mine.length) return null;

  async function withdraw(id: string, title: string) {
    if (!window.confirm(`Withdraw your suggestion "${title}"? The moderators won't see it any more.`)) return;
    setErr(null);
    try { await del.mutateAsync(id); }
    catch (e: any) { setErr(e?.message ?? "That didn't work. Please try again."); }
  }
  return (
    <section className="mt-4 surface p-3 text-sm">
      <p className="eyebrow px-1">Your room suggestions</p>
      <ul className="mt-2 space-y-2">
        {mine.slice(0, 5).map((s) => (
          <li key={s.id} className="px-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink truncate">{s.title}</span>
              <span className={cn("shrink-0 text-xs rounded-pill px-2 py-0.5",
                s.status === "approved" ? "bg-forest/10 text-forest" : s.status === "declined" ? "bg-ink/5 text-ink3" : "bg-terracotta/10 text-terracotta")}>
                {s.status === "pending" ? "Waiting for review" : s.status === "approved" ? "Approved" : "Not approved"}
              </span>
            </div>
            {s.review_note && <p className="text-xs text-ink2 mt-0.5">Moderator: {s.review_note}</p>}
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-ink3">{timeAgo(s.reviewed_at ?? s.created_at)}</p>
              {s.status === "pending" && (
                <button
                  type="button"
                  onClick={() => withdraw(s.id, s.title)}
                  disabled={del.isPending}
                  className="text-xs text-ink3 underline underline-offset-2 hover:text-crisis py-1"
                >
                  Withdraw
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {err && <p className="mt-2 text-xs text-crisis px-1">{err}</p>}
    </section>
  );
}
