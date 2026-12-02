"use client";
// Settings → People you've blocked.

import * as React from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useMyBlocks, useUnblockUser } from "@/lib/hooks/useNetworkSettings";

export function BlockedMembers() {
  const { data: blocks = [], isLoading, error } = useMyBlocks();
  const unblock = useUnblockUser();
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  async function onUnblock(id: string) {
    setErr(null);
    setPendingId(id);
    try {
      await unblock.mutateAsync(id);
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't unblock them. Please try again.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="surface p-6">
      <h2 className="font-display text-2xl">People you've blocked</h2>
      <p className="text-ink3 text-sm mt-1 max-w-prose">
        You and someone you've blocked can't see each other's profiles, connect or message, in either
        network. They aren't told. To block someone, use <strong>Block</strong> on their profile.
      </p>

      {isLoading ? (
        <p className="mt-5 text-sm text-ink3">Loading…</p>
      ) : error ? (
        <p className="mt-5 text-sm text-crisis">We couldn't load this list. Please try again later.</p>
      ) : blocks.length === 0 ? (
        <p className="mt-5 text-sm text-ink3">You haven't blocked anyone.</p>
      ) : (
        <ul className="mt-5 divide-y divide-line border border-line rounded-lg overflow-hidden">
          {blocks.map((b) => (
            <li key={b.id} className="px-4 py-3 bg-bone/60 flex items-center gap-3">
              <Avatar name={b.alias} color={b.avatarColor ?? "#b3563a"} src={b.avatarUrl} size={36} />
              <span className="flex-1 min-w-0 truncate text-ink">{b.alias}</span>
              <Button variant="outline" size="sm" onClick={() => onUnblock(b.id)} disabled={pendingId === b.id}>
                {pendingId === b.id ? "Unblocking…" : "Unblock"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="text-sm text-crisis mt-3">{err}</p>}
    </section>
  );
}
