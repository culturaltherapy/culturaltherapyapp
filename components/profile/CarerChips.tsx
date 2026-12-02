"use client";
// A carer's details as chips on a profile. Shown only when the carers
// network is the one being looked at.

import { Chip } from "@/components/ui/Chip";
import {
  CARER_TAGS, CARING_DURATION_OPTIONS, CARING_STATUS_OPTIONS, RELATIONSHIP_OPTIONS, labelFor,
} from "@/lib/carers/content";
import type { CarerPresence } from "@/lib/hooks/useCarerPresence";

export function CarerChips({ presence }: { presence: CarerPresence | null | undefined }) {
  if (!presence) return null;
  const about = [
    labelFor(CARING_STATUS_OPTIONS, presence.status),
    labelFor(RELATIONSHIP_OPTIONS, presence.relationship),
    presence.duration ? `Caring for ${labelFor(CARING_DURATION_OPTIONS, presence.duration).toLowerCase()}` : null,
  ].filter(Boolean) as string[];
  return (
    <>
      {about.map((t) => <Chip key={t} className="border-terracotta/60">{t}</Chip>)}
      {presence.tags.map((id) => <Chip key={id}>{labelFor(CARER_TAGS, id)}</Chip>)}
    </>
  );
}
