"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useActiveNetwork, NETWORK_LABEL } from "@/lib/networks";
import {
  useCoproSpaces, useCanStartCoproSpace, useRequestCoproSpace, useCancelCoproRequest,
  useRespondCoproRequest, type CoproSpace,
} from "@/lib/hooks/useCopro";
import { CoproMotif, useCoproAvailable, ROLE_LABEL } from "@/components/copro/shared";
import { CreateSpaceModal } from "@/components/copro/CreateSpaceModal";

export default function CoproducePage() {
  const { network } = useActiveNetwork();
  const { available, open, loading } = useCoproAvailable(network);
  const { data: spaces = [], isLoading, error } = useCoproSpaces(network);
  const { data: canStart = false } = useCanStartCoproSpace(network);
  const [creating, setCreating] = React.useState(false);

  if (loading) return <Spinner />;
  if (!available) {
    return (
      <div className="max-w-prose">
        <p className="eyebrow flex items-center gap-2">Co-production spaces <span className="text-terracotta"><CoproMotif network={network} /></span></p>
        <h1 className="font-display text-3xl mt-2">Coming soon.</h1>
        <p className="text-ink2 mt-2">Co-production spaces aren't open in the {NETWORK_LABEL[network].toLowerCase()} network yet.</p>
      </div>
    );
  }

  const invitations = spaces.filter((s) => s.myInvitationId);
  const mine = spaces.filter((s) => s.myRole);
  const others = spaces.filter((s) => !s.myRole && !s.myInvitationId && s.visibility === "listed" && !s.archived_at);

  return (
    <div>
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="eyebrow flex items-center gap-2">
            Co-production spaces · {NETWORK_LABEL[network]}
            <span className="text-terracotta"><CoproMotif network={network} /></span>
          </p>
          <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-tight max-w-[20ch]">{network === "carers" ? "Make carer support together." : "Make peer support together."}</h1>
          <p className="text-ink2 mt-2 max-w-prose">
            {network === "carers"
              ? "Share what you know, gather documents, and shape guidance with other carers."
              : "Share what you know, gather documents, and shape guidance with people who've lived it."}
          </p>
          {!open && (
            <p className="mt-3 text-xs text-ochre">Moderator preview: co-production isn't switched on for members yet.</p>
          )}
        </div>
        {canStart && (
          <Button onClick={() => setCreating(true)} className="self-start sm:self-auto">
            <Icon name="plus" size={14} /> Start a space
          </Button>
        )}
      </header>

      {isLoading ? <Spinner /> : error ? (
        <p className="mt-8 text-sm text-crisis">We couldn't load co-production spaces. Please try again later.</p>
      ) : (
        <div className="mt-8 space-y-10">
          {invitations.length > 0 && (
            <Section title="Invitations">
              {invitations.map((s) => <SpaceCard key={s.id} s={s} />)}
            </Section>
          )}
          <Section title="Your spaces" empty={mine.length === 0 ? "You're not in any co-production spaces yet." : undefined}>
            {mine.map((s) => <SpaceCard key={s.id} s={s} />)}
          </Section>
          <Section title="Spaces you can join" empty={others.length === 0 ? "No other spaces are open to join right now." : undefined}>
            {others.map((s) => <SpaceCard key={s.id} s={s} />)}
          </Section>
        </div>
      )}

      <CreateSpaceModal open={creating} onClose={() => setCreating(false)} network={network} />
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-2xl">{title}</h2>
      {empty ? <p className="mt-2 text-sm text-ink3">{empty}</p> : <ul className="mt-3 grid gap-3 sm:grid-cols-2">{children}</ul>}
    </section>
  );
}

function SpaceCard({ s }: { s: CoproSpace }) {
  const request = useRequestCoproSpace();
  const cancel = useCancelCoproRequest();
  const respond = useRespondCoproRequest();
  const [err, setErr] = React.useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); } catch (e: any) { setErr(e?.message ?? "Something went wrong."); }
  };

  return (
    <li className="surface p-4 flex flex-col gap-3">
      <Link href={`/coproduce/${s.id}`} className="block">
        <strong className="text-ink text-lg flex items-center justify-between gap-2">
          {s.title} <Icon name="arrow" size={14} />
        </strong>
        {s.purpose && <p className="text-sm text-ink2 mt-1 line-clamp-2">{s.purpose}</p>}
        <p className="text-xs text-ink3 mt-2">
          {s.myRole ? `You're a ${ROLE_LABEL[s.myRole].toLowerCase()}` : s.join_mode === "invite" ? "Invite only" : "Ask to join"}
          {s.archived_at ? " · Archived" : ""}
        </p>
      </Link>
      {!s.myRole && (
        <div className="flex flex-wrap gap-2">
          {s.myInvitationId ? (
            <>
              <Button size="sm" disabled={respond.isPending} onClick={() => run(() => respond.mutateAsync({ requestId: s.myInvitationId!, accept: true }))}>Accept invitation</Button>
              <Button size="sm" variant="outline" disabled={respond.isPending} onClick={() => run(() => respond.mutateAsync({ requestId: s.myInvitationId!, accept: false }))}>Decline</Button>
            </>
          ) : s.myPendingRequestId ? (
            <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => run(() => cancel.mutateAsync({ requestId: s.myPendingRequestId! }))}>Cancel request</Button>
          ) : s.join_mode === "request" ? (
            <Button size="sm" disabled={request.isPending} onClick={() => run(() => request.mutateAsync({ spaceId: s.id }))}>Ask to join</Button>
          ) : null}
        </div>
      )}
      {err && <p className="text-xs text-crisis">{err}</p>}
    </li>
  );
}

function Spinner() {
  return (
    <div className="flex justify-center py-16">
      <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
    </div>
  );
}
