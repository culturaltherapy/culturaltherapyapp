"use client";
// Small pieces shared by the co-production screens.

import { Sankofa, Ubuntu } from "@/components/motifs/Motifs";
import { useAppFlag, type AppFlag } from "@/lib/hooks/useAppFlag";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import type { NetworkKind } from "@/lib/networks";
import type { CoproRole } from "@/lib/hooks/useCopro";

/** One motif tradition per surface: Adinkra (Sankofa) for lived experience, Ubuntu for carers. */
export function CoproMotif({ network, size = 14 }: { network: NetworkKind; size?: number }) {
  return network === "carers" ? <Ubuntu size={size} /> : <Sankofa size={size} />;
}

export const COPRO_FLAG: Record<NetworkKind, AppFlag> = {
  lived_experience: "coproduction_enabled",
  carers: "coproduction_carers_enabled",
};

/**
 * Is co-production available to this member in this network? Open to everyone
 * once its switch is on; before that, only moderators (so the team can test).
 */
export function useCoproAvailable(network: NetworkKind) {
  const isModerator = useIsModerator();
  const { data: open = false, isLoading } = useAppFlag(COPRO_FLAG[network]);
  return { available: open || isModerator, open, isModerator, loading: isLoading };
}

export const ROLE_LABEL: Record<CoproRole, string> = {
  facilitator: "Facilitator",
  contributor: "Contributor",
  observer: "Observer",
};

export const ROLE_HELP: Record<CoproRole, string> = {
  facilitator: "Runs the space: approves members, sets roles and can remove posts.",
  contributor: "Takes part fully: discussions, documents and notes.",
  observer: "Can read and attend, but can't add content.",
};

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
