"use client";
// Corroboration and links for one item (a discussion, document or decision).

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { ReportButton } from "@/components/moderation/ReportButton";
import { useSession } from "@/lib/hooks/useSession";
import type { CoproSpace } from "@/lib/hooks/useCopro";
import {
  useCoproLinks, useAddCoproLink, useDeleteCoproLink,
  useCorroborations, useAddCorroboration, useDeleteCorroboration, useCoproItemIndex,
  CORROBORATION_LABEL, corroborationLabel, ITEM_TYPE_LABEL, ITEM_TAB,
  type CoproItemType, type CorroborationKind, type CoproItemRef,
} from "@/lib/hooks/useCoproKnowledge";

const KINDS = Object.keys(CORROBORATION_LABEL) as CorroborationKind[];

export function KnowledgePanel({ space, itemType, itemId }: { space: CoproSpace; itemType: CoproItemType; itemId: string }) {
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <CorroborationSection space={space} itemType={itemType} itemId={itemId} canWrite={canWrite} />
      <LinksSection space={space} itemType={itemType} itemId={itemId} canWrite={canWrite} />
    </div>
  );
}

function useGoToItem(spaceId: string) {
  const router = useRouter();
  return (ref: { type: CoproItemType; id: string }) =>
    router.push(`/coproduce/${spaceId}?tab=${ITEM_TAB[ref.type]}&item=${ref.id}`);
}

// ── Corroboration ──────────────────────────────────────────────────────────

function CorroborationSection({ space, itemType, itemId, canWrite }: { space: CoproSpace; itemType: CoproItemType; itemId: string; canWrite: boolean }) {
  const { userId } = useSession();
  const { data: all = [] } = useCorroborations(space.id);
  const index = useCoproItemIndex(space.id);
  const del = useDeleteCorroboration();
  const go = useGoToItem(space.id);
  const [adding, setAdding] = React.useState(false);
  const mine = all.filter((c) => c.item_type === itemType && c.item_id === itemId);
  const counts = KINDS.map((k) => ({ k, n: mine.filter((c) => c.kind === k).length })).filter((x) => x.n > 0);

  return (
    <section className="rounded-lg border border-line p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">Corroboration</h3>
        {canWrite && <button onClick={() => setAdding(true)} className="text-sm text-terracotta hover:underline">Add</button>}
      </div>
      {mine.length === 0 ? (
        <p className="mt-1 text-sm text-ink3">Nobody has corroborated this yet.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink2">
            Corroborated by {new Set(mine.filter((c) => c.kind !== "questions_this").map((c) => c.created_by)).size}
            {" · "}{counts.map((x) => `${corroborationLabel(x.k, space.networks)} (${x.n})`).join(" · ")}
          </p>
          <ul className="mt-3 space-y-2">
            {mine.map((c) => {
              const source = c.source_document_id ? index.get("document", c.source_document_id) : undefined;
              return (
                <li key={c.id} className="text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span><strong>{c.alias}</strong> · {corroborationLabel(c.kind, space.networks)}</span>
                    {c.created_by === userId ? (
                      <button onClick={() => del.mutate({ id: c.id, spaceId: space.id })} className="text-xs text-ink3 hover:text-crisis">Remove</button>
                    ) : (
                      <ReportButton targetKind="comment" targetTable="copro_corroborations" targetId={c.id} targetLabel="this corroboration" />
                    )}
                  </div>
                  {c.note && <p className="text-ink2 mt-0.5">{c.note}</p>}
                  {source && (
                    <button onClick={() => go(source)} className="text-xs text-terracotta hover:underline mt-0.5">
                      Source: {source.title}{c.anchor_page ? `, page ${c.anchor_page}` : ""}
                    </button>
                  )}
                  {c.anchor_quote && <p className="text-xs text-ink3 italic mt-0.5">"{c.anchor_quote}"</p>}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {adding && <AddCorroboration space={space} itemType={itemType} itemId={itemId} onClose={() => setAdding(false)} documents={index.items.filter((i) => i.type === "document")} />}
    </section>
  );
}

function AddCorroboration({ space, itemType, itemId, onClose, documents }: {
  space: CoproSpace; itemType: CoproItemType; itemId: string; onClose: () => void; documents: CoproItemRef[];
}) {
  const add = useAddCorroboration();
  const [kind, setKind] = React.useState<CorroborationKind>("lived_this_too");
  const [note, setNote] = React.useState("");
  const [sourceId, setSourceId] = React.useState("");
  const [page, setPage] = React.useState("");
  const [quote, setQuote] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const needsNote = kind === "questions_this";

  async function save() {
    setErr(null);
    try {
      await add.mutateAsync({
        spaceId: space.id, itemType, itemId, kind, note,
        sourceDocumentId: kind === "has_source" ? sourceId || null : null,
        page: kind === "has_source" && page ? parseInt(page, 10) : null,
        quote: kind === "has_source" ? quote : "",
      });
      onClose();
    } catch (e: any) { setErr(e?.message ?? "We couldn't save that."); }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Corroborate"
      footer={
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={add.isPending || (needsNote && !note.trim()) || (kind === "has_source" && !sourceId && !note.trim())}>Save</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-2">
          {KINDS.map((k) => (
            <label key={k} className="flex items-start gap-3 text-[15px]">
              <input type="radio" className="mt-1 accent-terracotta" checked={kind === k} onChange={() => setKind(k)} />
              <span>{corroborationLabel(k, space.networks)}</span>
            </label>
          ))}
        </fieldset>
        {kind === "has_source" && (
          <>
            <Field label="Source document">
              <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <option value="">Choose a document in this space</option>
                {documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
              <Field label="Page (optional)"><Input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, "").slice(0, 5))} /></Field>
              <Field label="Quote (optional)"><Input value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={500} /></Field>
            </div>
          </>
        )}
        <Field label={needsNote ? "What do you question, and why?" : "Note (optional)"}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <p className="text-xs text-ink3">Speak from your own experience. Please don't name or identify anyone.</p>
        {err && <p className="text-sm text-crisis">{err}</p>}
      </div>
    </Modal>
  );
}

// ── Links ──────────────────────────────────────────────────────────────────

function LinksSection({ space, itemType, itemId, canWrite }: { space: CoproSpace; itemType: CoproItemType; itemId: string; canWrite: boolean }) {
  const { userId } = useSession();
  const { data: links = [] } = useCoproLinks(space.id);
  const index = useCoproItemIndex(space.id);
  const del = useDeleteCoproLink();
  const go = useGoToItem(space.id);
  const [adding, setAdding] = React.useState(false);

  const outgoing = links.filter((l) => l.from_type === itemType && l.from_id === itemId);
  const incoming = links.filter((l) => l.to_type === itemType && l.to_id === itemId);

  const row = (l: (typeof links)[number], ref: CoproItemRef | undefined, dir: "to" | "from") => (
    <li key={l.id + dir} className="text-sm">
      <div className="flex items-start justify-between gap-2">
        {ref ? (
          <button onClick={() => go(ref)} className="text-left text-terracotta hover:underline">
            {ITEM_TYPE_LABEL[ref.type]}: {ref.title}{l.anchor_page && dir === "to" ? `, page ${l.anchor_page}` : ""}
          </button>
        ) : <span className="text-ink3">An item that's no longer available</span>}
        {(l.created_by === userId || space.myRole === "facilitator") && (
          <button onClick={() => del.mutate({ id: l.id, spaceId: space.id })} className="text-xs text-ink3 hover:text-crisis shrink-0">Remove</button>
        )}
      </div>
      {l.anchor_quote && <p className="text-xs text-ink3 italic">"{l.anchor_quote}"</p>}
      {l.note && <p className="text-xs text-ink2">{l.note} <span className="text-ink3">· {l.alias}</span></p>}
    </li>
  );

  return (
    <section className="rounded-lg border border-line p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">Links</h3>
        {canWrite && <button onClick={() => setAdding(true)} className="text-sm text-terracotta hover:underline">Link to…</button>}
      </div>
      {outgoing.length === 0 && incoming.length === 0 && <p className="mt-1 text-sm text-ink3">Not linked to anything yet.</p>}
      {outgoing.length > 0 && (
        <>
          <p className="eyebrow mt-3 mb-1">Links to</p>
          <ul className="space-y-1.5">{outgoing.map((l) => row(l, index.get(l.to_type, l.to_id), "to"))}</ul>
        </>
      )}
      {incoming.length > 0 && (
        <>
          <p className="eyebrow mt-3 mb-1">Referenced in</p>
          <ul className="space-y-1.5">{incoming.map((l) => row(l, index.get(l.from_type, l.from_id), "from"))}</ul>
        </>
      )}
      {adding && (
        <AddLink space={space} fromType={itemType} fromId={itemId} onClose={() => setAdding(false)}
          options={index.items.filter((i) => !(i.type === itemType && i.id === itemId))} />
      )}
    </section>
  );
}

function AddLink({ space, fromType, fromId, onClose, options }: {
  space: CoproSpace; fromType: CoproItemType; fromId: string; onClose: () => void; options: CoproItemRef[];
}) {
  const add = useAddCoproLink();
  const [target, setTarget] = React.useState("");
  const [page, setPage] = React.useState("");
  const [quote, setQuote] = React.useState("");
  const [note, setNote] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const chosen = options.find((o) => `${o.type}:${o.id}` === target);

  async function save() {
    if (!chosen) return;
    setErr(null);
    try {
      await add.mutateAsync({
        spaceId: space.id, fromType, fromId, toType: chosen.type, toId: chosen.id,
        page: chosen.type === "document" && page ? parseInt(page, 10) : null, quote, note,
      });
      onClose();
    } catch (e: any) { setErr(e?.message ?? "We couldn't add that link."); }
  }

  const groups: CoproItemRef["type"][] = ["document", "note", "thread", "decision"];
  return (
    <Modal
      open
      onClose={onClose}
      title="Link to something in this space"
      footer={
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={!chosen || add.isPending}>Add link</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Link to">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose…</option>
            {groups.map((g) => {
              const items = options.filter((o) => o.type === g);
              return items.length ? (
                <optgroup key={g} label={`${ITEM_TYPE_LABEL[g]}s`}>
                  {items.map((o) => <option key={o.id} value={`${o.type}:${o.id}`}>{o.title}</option>)}
                </optgroup>
              ) : null;
            })}
          </Select>
        </Field>
        {chosen?.type === "document" && (
          <Field label="Page (optional)">
            <Input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, "").slice(0, 5))} />
          </Field>
        )}
        <Field label="Quote (optional)" hint="A short passage you're pointing to">
          <Input value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={500} />
        </Field>
        <Field label="Why link these? (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
        {err && <p className="text-sm text-crisis">{err}</p>}
      </div>
    </Modal>
  );
}
