"use client";
// Consent-based decisions: someone proposes, members agree, stand aside or
// object (with a reason), and a facilitator records the outcome.

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { cn, timeAgo } from "@/lib/utils";
import { useSession } from "@/lib/hooks/useSession";
import type { CoproSpace } from "@/lib/hooks/useCopro";
import {
  useCoproDecisions, useProposeDecision, useRespondDecision, useWithdrawResponse, useCloseDecision, useDeleteDecision,
  RESPONSE_LABEL, type CoproDecision, type DecisionResponse,
} from "@/lib/hooks/useCoproKnowledge";
import { KnowledgePanel } from "@/components/copro/KnowledgePanel";

const STATUS_LABEL: Record<CoproDecision["status"], string> = {
  open: "Open for responses",
  agreed: "Agreed",
  not_agreed: "Not agreed",
  withdrawn: "Withdrawn",
};

export function DecisionsTab({ space, openItemId }: { space: CoproSpace; openItemId?: string | null }) {
  const { data: decisions = [], isLoading } = useCoproDecisions(space.id);
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  const [openId, setOpenId] = React.useState<string | null>(openItemId ?? null);
  const [proposing, setProposing] = React.useState(false);
  React.useEffect(() => { if (openItemId) setOpenId(openItemId); }, [openItemId]);

  const open = decisions.find((d) => d.id === openId);
  if (open) return <DecisionView space={space} d={open} canWrite={canWrite} onBack={() => setOpenId(null)} />;

  const active = decisions.filter((d) => d.status === "open");
  const closed = decisions.filter((d) => d.status !== "open");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-ink2 max-w-prose">
          Decisions are agreed by consent: everyone can agree, stand aside, or object with a reason. A facilitator records the outcome.
        </p>
        {canWrite && !proposing && <Button size="sm" onClick={() => setProposing(true)}><Icon name="plus" size={14} /> Propose a decision</Button>}
      </div>
      {proposing && <ProposeForm spaceId={space.id} onDone={(id) => { setProposing(false); if (id) setOpenId(id); }} />}

      {isLoading ? <p className="text-sm text-ink3">Loading…</p> : decisions.length === 0 ? (
        <p className="text-sm text-ink3">No decisions yet.</p>
      ) : (
        <>
          <DecisionList title="Open" items={active} onOpen={setOpenId} />
          <DecisionList title="Decided" items={closed} onOpen={setOpenId} />
        </>
      )}
    </div>
  );
}

function DecisionList({ title, items, onOpen }: { title: string; items: CoproDecision[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="font-display text-xl">{title}</h3>
      <ul className="mt-2 surface divide-y divide-line">
        {items.map((d) => {
          const n = (r: DecisionResponse) => d.responses.filter((x) => x.response === r).length;
          return (
            <li key={d.id}>
              <button onClick={() => onOpen(d.id)} className="w-full text-left px-4 py-3 flex items-start gap-3">
                <span className="flex-1 min-w-0">
                  <strong className="block text-ink truncate">{d.title}</strong>
                  <span className="block text-xs text-ink3 mt-0.5">
                    {STATUS_LABEL[d.status]} · {n("agree")} agree · {n("stand_aside")} stand aside · {n("object")} object · {d.alias}, {timeAgo(d.created_at)}
                  </span>
                </span>
                <Icon name="arrow" size={14} className="mt-1 text-ink3" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ProposeForm({ spaceId, onDone }: { spaceId: string; onDone: (id?: string) => void }) {
  const propose = useProposeDecision();
  const [title, setTitle] = React.useState("");
  const [proposal, setProposal] = React.useState("");
  const [closes, setCloses] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  async function save() {
    setErr(null);
    try {
      const id = await propose.mutateAsync({ spaceId, title, proposal, closesAt: closes ? new Date(`${closes}T23:59:00`).toISOString() : null });
      onDone(id);
    } catch (e: any) { setErr(e?.message ?? "We couldn't save the proposal."); }
  }

  return (
    <div className="surface p-4 space-y-3">
      <Field label="What are we deciding?"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="e.g. The guide uses plain English throughout" /></Field>
      <Field label="The proposal"><Textarea rows={4} value={proposal} onChange={(e) => setProposal(e.target.value)} maxLength={5000} /></Field>
      <Field label="Responses close on (optional)"><Input type="date" value={closes} onChange={(e) => setCloses(e.target.value)} /></Field>
      <p className="text-xs text-ink3">Contributors and facilitators will be notified.</p>
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => onDone()}>Cancel</Button>
        <Button size="sm" onClick={save} disabled={title.trim().length < 3 || !proposal.trim() || propose.isPending}>Propose</Button>
      </div>
    </div>
  );
}

function DecisionView({ space, d, canWrite, onBack }: { space: CoproSpace; d: CoproDecision; canWrite: boolean; onBack: () => void }) {
  const { userId } = useSession();
  const respond = useRespondDecision();
  const withdraw = useWithdrawResponse();
  const close = useCloseDecision();
  const del = useDeleteDecision();
  const mine = d.responses.find((r) => r.user_id === userId);
  const [choice, setChoice] = React.useState<DecisionResponse | null>(mine?.response ?? null);
  const [reason, setReason] = React.useState(mine?.reason ?? "");
  const [outcomeNote, setOutcomeNote] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const isOpen = d.status === "open" && !(d.closes_at && new Date(d.closes_at) < new Date());
  const isFacilitator = space.myRole === "facilitator";
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); } catch (e: any) { setErr(e?.message ?? "Something went wrong."); }
  };

  const groups: DecisionResponse[] = ["agree", "stand_aside", "object"];

  return (
    <div>
      <button onClick={onBack} className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> All decisions
      </button>
      <article className="mt-3 surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">{STATUS_LABEL[d.status]}{d.closes_at && d.status === "open" ? ` · closes ${new Date(d.closes_at).toLocaleDateString("en-GB")}` : ""}</p>
            <h2 className="font-display text-2xl leading-tight mt-1">{d.title}</h2>
            <p className="text-xs text-ink3 mt-1">Proposed by {d.alias}, {timeAgo(d.created_at)}</p>
          </div>
          {d.created_by !== userId && <ReportButton targetKind="post" targetTable="copro_decisions" targetId={d.id} targetLabel="this decision" />}
        </div>
        <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-wrap">{d.proposal}</p>
        {d.status !== "open" && d.outcome_note && (
          <p className="mt-4 rounded-md bg-bone border border-line px-3 py-2 text-sm"><strong>Outcome:</strong> {d.outcome_note}</p>
        )}
      </article>

      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        {groups.map((g) => {
          const rs = d.responses.filter((r) => r.response === g);
          return (
            <div key={g} className="rounded-lg border border-line p-3">
              <p className="eyebrow">{RESPONSE_LABEL[g]} ({rs.length})</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {rs.map((r) => (
                  <li key={r.id}>
                    <strong>{r.alias}</strong>
                    {r.reason && <span className="block text-ink2">{r.reason}</span>}
                    {r.user_id !== userId && r.reason && (
                      <ReportButton targetKind="comment" targetTable="copro_decision_responses" targetId={r.id} targetLabel="this response" />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {isOpen && canWrite && (
        <section className="mt-4 surface p-4 space-y-3">
          <p className="eyebrow">Your response</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Your response">
            {groups.map((g) => (
              <button key={g} role="radio" aria-checked={choice === g} onClick={() => setChoice(g)}
                className={cn("px-3 py-2 rounded-md border text-sm", choice === g ? "bg-ink text-bone border-ink" : "border-line hover:bg-ink/5")}>
                {RESPONSE_LABEL[g]}
              </button>
            ))}
          </div>
          <Field label={choice === "object" ? "Why do you object? (needed)" : "Reason (optional)"}>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!choice || respond.isPending || (choice === "object" && !reason.trim())}
              onClick={() => run(() => respond.mutateAsync({ spaceId: space.id, decisionId: d.id, response: choice!, reason }))}>
              {mine ? "Update my response" : "Send response"}
            </Button>
            {mine && (
              <Button size="sm" variant="outline" onClick={() => run(async () => { await withdraw.mutateAsync({ spaceId: space.id, decisionId: d.id }); setChoice(null); setReason(""); })}>
                Withdraw my response
              </Button>
            )}
          </div>
        </section>
      )}

      {d.status === "open" && (isFacilitator || d.created_by === userId) && (
        <section className="mt-4 rounded-lg border border-line p-4 space-y-3">
          <p className="eyebrow">{isFacilitator ? "Record the outcome" : "Your proposal"}</p>
          {isFacilitator && (
            <Field label="Outcome note (optional)">
              <Input value={outcomeNote} onChange={(e) => setOutcomeNote(e.target.value)} maxLength={2000} placeholder="e.g. Agreed at the March meeting" />
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            {isFacilitator && (
              <>
                <Button size="sm" onClick={() => run(() => close.mutateAsync({ spaceId: space.id, decisionId: d.id, status: "agreed", note: outcomeNote }))}>Mark as agreed</Button>
                <Button size="sm" variant="outline" onClick={() => run(() => close.mutateAsync({ spaceId: space.id, decisionId: d.id, status: "not_agreed", note: outcomeNote }))}>Mark as not agreed</Button>
              </>
            )}
            <Button size="sm" variant="outline" onClick={() => run(() => close.mutateAsync({ spaceId: space.id, decisionId: d.id, status: "withdrawn", note: outcomeNote }))}>Withdraw proposal</Button>
            {(isFacilitator || (d.created_by === userId && d.responses.length === 0)) && (
              <button className="text-xs text-ink3 hover:text-crisis" onClick={() => {
                if (confirm("Delete this decision? This can't be undone.")) run(async () => { await del.mutateAsync({ spaceId: space.id, decisionId: d.id }); onBack(); });
              }}>Delete</button>
            )}
          </div>
        </section>
      )}

      {err && <p className="mt-3 text-sm text-crisis">{err}</p>}
      <KnowledgePanel space={space} itemType="decision" itemId={d.id} />
    </div>
  );
}
