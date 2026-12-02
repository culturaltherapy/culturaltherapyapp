"use client";
// Settings → Your networks: which networks you're in, leaving one, and the
// opt-ins that control how the two networks meet.

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAppFlag } from "@/lib/hooks/useAppFlag";
import { NETWORK_LABEL, type NetworkKind } from "@/lib/networks";
import {
  useMyMemberships, useSetOptIn, useLeaveNetwork,
  type Membership, type OptInKey,
} from "@/lib/hooks/useNetworkSettings";

const ORDER: NetworkKind[] = ["lived_experience", "carers"];

const LEAVE_EFFECTS: Record<NetworkKind, string[]> = {
  lived_experience: [
    "You'll be removed from your lived experience Tribes.",
    "Lived experience members won't be able to find you or message you through that network.",
    "Your account and your other network stay as they are.",
  ],
  carers: [
    "You'll be removed from your carers Tribes.",
    "Carers won't be able to find you or message you through the carers network.",
    "Your account and your other network stay as they are.",
  ],
};

function formatDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function NetworkSettings() {
  const { data: memberships = [], isLoading, error } = useMyMemberships();
  const { data: carersOpen = false } = useAppFlag("carers_network_enabled");
  const [leaving, setLeaving] = React.useState<NetworkKind | null>(null);

  const active = memberships.filter((m) => m.status === "active" && m.joinedAt);
  const byNetwork = (n: NetworkKind) => memberships.find((m) => m.network === n);

  return (
    <section className="surface p-6">
      <h2 className="font-display text-2xl">Your networks</h2>
      <p className="text-ink3 text-sm mt-1">
        Cultural Therapy has two networks that are kept separate. You can be in one or both.
      </p>

      {isLoading ? (
        <p className="mt-5 text-sm text-ink3">Loading…</p>
      ) : error ? (
        <p className="mt-5 text-sm text-crisis">We couldn't load your networks. Please try again later.</p>
      ) : (
        <ul className="mt-5 divide-y divide-line border border-line rounded-lg overflow-hidden">
          {ORDER.map((n) => (
            <NetworkRow
              key={n}
              network={n}
              membership={byNetwork(n)}
              onlyNetwork={active.length === 1 && active[0].network === n}
              carersOpen={carersOpen}
              onLeave={() => setLeaving(n)}
            />
          ))}
        </ul>
      )}

      {active.length > 1 && <SharingOptIns memberships={active} />}

      <LeaveModal network={leaving} onClose={() => setLeaving(null)} />
    </section>
  );
}

function NetworkRow({ network, membership, onlyNetwork, carersOpen, onLeave }: {
  network: NetworkKind;
  membership: Membership | undefined;
  onlyNetwork: boolean;
  carersOpen: boolean;
  onLeave: () => void;
}) {
  const isActive = membership?.status === "active" && !!membership.joinedAt;
  const hasLeft = membership?.status === "left";
  const suspended = membership?.status === "suspended";
  // Only the carers network has a join flow for existing members today
  const canJoin = network === "carers" && carersOpen && !isActive && !suspended;

  let statusLine: string;
  if (isActive) statusLine = `Member since ${formatDate(membership!.joinedAt)}`;
  else if (hasLeft) statusLine = "You left this network";
  else if (suspended) statusLine = "Your membership is paused. Contact us if you think this is a mistake.";
  else statusLine = "Not joined";

  return (
    <li className="px-4 py-4 bg-bone/60 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
      <div>
        <strong className="text-ink">{NETWORK_LABEL[network]} network</strong>
        <p className="text-sm text-ink2 mt-0.5">{statusLine}</p>
        {isActive && onlyNetwork && (
          <p className="text-xs text-ink3 mt-1">
            This is your only network. To leave Cultural Therapy altogether, deactivate your account below.
          </p>
        )}
      </div>
      <div className="shrink-0">
        {isActive && !onlyNetwork && (
          <Button variant="outline" size="sm" onClick={onLeave}>Leave network</Button>
        )}
        {canJoin && (
          <Link href="/carers/join">
            <Button size="sm">{hasLeft ? "Join again" : "Join"}</Button>
          </Link>
        )}
      </div>
    </li>
  );
}

function LeaveModal({ network, onClose }: { network: NetworkKind | null; onClose: () => void }) {
  const leave = useLeaveNetwork();
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => { setErr(null); }, [network]);

  async function confirm() {
    if (!network) return;
    setErr(null);
    try {
      await leave.mutateAsync(network);
      onClose();
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't take you out of this network. Please try again.");
    }
  }

  return (
    <Modal
      open={!!network}
      onClose={onClose}
      title={network ? `Leave the ${NETWORK_LABEL[network].toLowerCase()} network?` : ""}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={leave.isPending}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={confirm} disabled={leave.isPending}>
            {leave.isPending ? "Leaving…" : "Yes, leave"}
          </Button>
        </div>
      }
    >
      {network && (
        <>
          <ul className="space-y-1.5 text-[15px] leading-relaxed list-disc pl-5">
            {LEAVE_EFFECTS[network].map((t) => <li key={t}>{t}</li>)}
          </ul>
          <p className="text-sm text-ink3 mt-3">
            {network === "carers"
              ? "You can join again later from this page. You'll go through the carer steps again."
              : "To come back to this network later, contact us."}
          </p>
          {err && <p className="text-sm text-crisis mt-3">{err}</p>}
        </>
      )}
    </Modal>
  );
}

const OPT_INS: { key: OptInKey; field: keyof Membership; label: string; hint?: string }[] = [
  {
    key: "reveal_membership_to_other_network",
    field: "revealMembership",
    label: "Let each network see that I'm also in the other one.",
  },
  {
    key: "bridge_opt_in",
    field: "bridgeOptIn",
    label: "Show me shared spaces where both networks talk together.",
    hint: "Shared spaces haven't opened yet. This takes effect when they do.",
  },
  {
    key: "discoverable_cross_network",
    field: "discoverableCrossNetwork",
    label: "Let members of the other network find me.",
    hint: "Finding people across networks hasn't opened yet. Only people who've also turned this on will see you.",
  },
];

function SharingOptIns({ memberships }: { memberships: Membership[] }) {
  const setOptIn = useSetOptIn();
  const [err, setErr] = React.useState<string | null>(null);

  // Opt-ins are stored per network; Settings treats them as one choice
  async function toggle(key: OptInKey, value: boolean) {
    setErr(null);
    try {
      for (const m of memberships) await setOptIn.mutateAsync({ network: m.network, key, value });
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't save that. Please try again.");
    }
  }

  return (
    <fieldset className="mt-6 space-y-3">
      <legend className="eyebrow mb-1">Sharing between your networks</legend>
      <p className="text-sm text-ink2">
        Your username and photo are the same in both networks. Everything else stays separate unless you choose otherwise.
      </p>
      {OPT_INS.map((o) => {
        const checked = memberships.every((m) => !!m[o.field]);
        return (
          <label key={o.key} className="flex items-start gap-3 text-[15px] text-ink">
            <input
              type="checkbox"
              checked={checked}
              disabled={setOptIn.isPending}
              onChange={(e) => toggle(o.key, e.target.checked)}
              className="mt-1 accent-terracotta"
            />
            <span>
              {o.label}
              {o.hint && <span className="block text-xs text-ink3 mt-0.5">{o.hint}</span>}
            </span>
          </label>
        );
      })}
      {err && <p className="text-sm text-crisis">{err}</p>}
    </fieldset>
  );
}
