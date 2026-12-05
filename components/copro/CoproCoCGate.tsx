"use client";
// Shown in place of the co-production screens until the member has read and
// agreed to the co-production code of conduct. The database also refuses
// joining, asking to join or starting a space without it (migration 042).

import * as React from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useActiveNetwork, type NetworkKind } from "@/lib/networks";
import { COPRO_COC } from "@/lib/copro/coc";
import { useCoproSpace } from "@/lib/hooks/useCopro";
import { useCoproCocAccepted, useAcceptCoproCoc } from "@/lib/hooks/useCoproCoc";
import { CoproMotif, useCoproAvailable } from "@/components/copro/shared";

// Inside a space (and its meetings) the space's own networks decide which code
// of conduct applies, as the database does (copro_coc_required). Elsewhere,
// the network the member is browsing.
export function CoproCoCGate({ children }: { children: React.ReactNode }) {
  const { network: active } = useActiveNetwork();
  const params = useParams<{ id?: string }>();
  const spaceId = params?.id;
  const { data: space, isLoading: spaceLoading } = useCoproSpace(spaceId);
  const networks: readonly NetworkKind[] = spaceId ? (space?.networks ?? []) : [active];

  const checks = [
    useNetworkCoc("lived_experience", networks.includes("lived_experience")),
    useNetworkCoc("carers", networks.includes("carers")),
  ];

  // Not open yet or not visible: the pages show their own message
  if ((spaceId && spaceLoading) || checks.some((c) => c.pending)) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" /></div>;
  }
  if (checks.some((c) => c.error)) {
    return <p className="py-16 text-center text-ink2">We couldn't load the code of conduct. Please reload the page.</p>;
  }
  const needed = checks.find((c) => c.needed);
  if (needed) return <CoproCoC key={needed.network} network={needed.network} />;
  return <>{children}</>;
}

function useNetworkCoc(network: NetworkKind, inUse: boolean) {
  const { available, loading } = useCoproAvailable(network);
  const enabled = inUse && available;
  const q = useCoproCocAccepted(network, enabled);
  return {
    network,
    pending: inUse && (loading || (enabled && q.isLoading)),
    error: enabled && !!q.error,
    needed: enabled && q.data === false,
  };
}

function CoproCoC({ network }: { network: NetworkKind }) {
  const clauses = COPRO_COC[network] ?? [];
  const [visited, setVisited] = React.useState<Record<string, boolean>>({});
  const [agreed, setAgreed] = React.useState(false);
  const accept = useAcceptCoproCoc(network);
  const allVisited = clauses.every((c) => visited[c.id]);

  return (
    <div className="max-w-prose">
      <p className="eyebrow flex items-center gap-2">
        Co-production code of conduct <span className="text-terracotta"><CoproMotif network={network} /></span>
      </p>
      <h1 className="font-display text-3xl mt-2">Before you co-produce.</h1>
      <p className="text-ink2 mt-2">
        Co-production spaces have a few extra agreements on top of the Cultural Therapy code of conduct.
        Tap each one to read it.
      </p>

      <ul className="space-y-2 mt-6">
        {clauses.map((c, i) => {
          const open = !!visited[c.id];
          return (
            <li key={c.id} className="surface overflow-hidden">
              <button
                onClick={() => setVisited((v) => ({ ...v, [c.id]: true }))}
                aria-expanded={open}
                className="w-full px-4 py-3 flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <span className={`h-6 w-6 shrink-0 rounded-full inline-flex items-center justify-center text-xs font-mono ${open ? "bg-forest text-bone" : "bg-line text-ink3"}`}>
                    {open ? "✓" : i + 1}
                  </span>
                  <strong className="text-ink">{c.title}</strong>
                </div>
                <Icon name="arrow" size={16} className={open ? "rotate-90 transition" : "transition"} />
              </button>
              {open && <p className="px-4 pb-4 text-ink2 text-[15px]">{c.body}</p>}
            </li>
          );
        })}
      </ul>

      <label className={`mt-5 flex items-start gap-3 text-[15px] ${allVisited ? "text-ink" : "text-ink3"}`}>
        <input
          type="checkbox"
          disabled={!allVisited}
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-1 accent-terracotta"
        />
        <span>
          I've read each clause and I agree to them.
          {!allVisited && <span className="block text-xs mt-0.5">Tap each clause above to enable this checkbox.</span>}
        </span>
      </label>

      {accept.error && (
        <p className="mt-3 text-sm text-crisis">{(accept.error as Error).message || "Something went wrong. Please try again."}</p>
      )}

      <Button
        className="mt-5"
        variant="secondary"
        disabled={!allVisited || !agreed || accept.isPending}
        onClick={() => accept.mutate(clauses.filter((c) => visited[c.id]).map((c) => c.id))}
      >
        {accept.isPending ? "Saving…" : "Agree and continue"}
      </Button>
    </div>
  );
}
