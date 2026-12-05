"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { useCreateCoproSpace } from "@/lib/hooks/useCopro";
import type { NetworkKind } from "@/lib/networks";

export function CreateSpaceModal({ open, onClose, network }: { open: boolean; onClose: () => void; network: NetworkKind }) {
  const router = useRouter();
  const create = useCreateCoproSpace();
  const [title, setTitle] = React.useState("");
  const [purpose, setPurpose] = React.useState("");
  const [visibility, setVisibility] = React.useState<"listed" | "unlisted">("listed");
  const [joinMode, setJoinMode] = React.useState<"request" | "invite">("request");
  const [err, setErr] = React.useState<string | null>(null);

  const canSave = title.trim().length >= 3 && !create.isPending;

  async function save() {
    setErr(null);
    try {
      const id = await create.mutateAsync({ title, purpose, network, visibility, joinMode });
      onClose();
      router.push(`/coproduce/${id}`);
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't create the space.");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a co-production space"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={create.isPending}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={!canSave}>{create.isPending ? "Creating…" : "Create space"}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Name" hint={network === "carers" ? "e.g. A guide for new carers" : "e.g. A peer support guide for families"}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Purpose (optional)" hint="What is this space for?">
          <Textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={1000} />
        </Field>
        <fieldset>
          <legend className="eyebrow mb-2">Who can find it</legend>
          <label className="flex items-start gap-3 text-[15px] mb-2">
            <input type="radio" checked={visibility === "listed"} onChange={() => setVisibility("listed")} className="mt-1 accent-terracotta" />
            <span>Listed: members of the network can find it.</span>
          </label>
          <label className="flex items-start gap-3 text-[15px]">
            <input type="radio" checked={visibility === "unlisted"} onChange={() => setVisibility("unlisted")} className="mt-1 accent-terracotta" />
            <span>Unlisted: only people you invite can see it.</span>
          </label>
        </fieldset>
        <fieldset>
          <legend className="eyebrow mb-2">How people join</legend>
          <label className="flex items-start gap-3 text-[15px] mb-2">
            <input type="radio" checked={joinMode === "request"} onChange={() => setJoinMode("request")} className="mt-1 accent-terracotta" />
            <span>People ask to join, and a facilitator approves.</span>
          </label>
          <label className="flex items-start gap-3 text-[15px]">
            <input type="radio" checked={joinMode === "invite"} onChange={() => setJoinMode("invite")} className="mt-1 accent-terracotta" />
            <span>Invite only.</span>
          </label>
        </fieldset>
        <p className="text-xs text-ink3">You'll be the facilitator. You can add more facilitators later.</p>
        {err && <p className="text-sm text-crisis">{err}</p>}
      </div>
    </Modal>
  );
}
