"use client";

// Onboarding steps for the carers network (and the "both" path).

import * as React from "react";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Chip } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Ubuntu } from "@/components/motifs/Motifs";
import {
  CARING_STATUS_OPTIONS,
  RELATIONSHIP_OPTIONS,
  CARING_DURATION_OPTIONS,
  CARER_TAGS,
  carerPromptLibrary,
  carerAnswerNudge,
  type CaringStatus,
  type Relationship,
  type CaringDuration,
} from "@/lib/carers/content";
import { validateMeaningful, getPromptValidationRule } from "@/lib/validation";
import { StepHeader, ChoiceCard } from "./ui";
import type { JoiningAs } from "./flow";

export type CarerDraft = {
  status: CaringStatus | "";
  relationship: Relationship | "";
  duration: CaringDuration | "";
  tags: string[];
  prompts: { question: string; answer: string }[];
  ageAttested: boolean;
};

export type OptIns = {
  crossDiscovery: boolean;
  bridges: boolean;
  revealMembership: boolean;
};

export const EMPTY_CARER: CarerDraft = {
  status: "", relationship: "", duration: "", tags: [], prompts: [], ageAttested: false,
};
export const EMPTY_OPTINS: OptIns = { crossDiscovery: false, bridges: false, revealMembership: false };

/** Adults only in v1. Returns null when unknown. */
export function ageFromBirthYear(birthYear: string): number | null {
  const n = parseInt(birthYear, 10);
  if (!Number.isFinite(n) || n < 1900) return null;
  return new Date().getFullYear() - n;
}

export function carerPromptsAnswered(prompts: CarerDraft["prompts"]): number {
  return prompts.filter((p) =>
    validateMeaningful(p.answer, getPromptValidationRule(p.question, carerPromptLibrary)).ok
  ).length;
}

// ── Who are you joining as? ──────────────────────────────────────────────
export function StepJoiningAs({ value, onChange }: { value: JoiningAs; onChange: (v: JoiningAs) => void }) {
  return (
    <div>
      <StepHeader
        kicker="Joining as"
        title="Who are you joining as?"
        body="Cultural Therapy has two networks. You can be part of one or both, and choose what each one sees."
      />
      <div role="radiogroup" aria-label="Joining as" className="space-y-3">
        <ChoiceCard
          selected={value === "le"}
          onSelect={() => onChange("le")}
          title="Someone with lived experience"
          body="Find a Tribe who shares your roots and what you've lived through."
        />
        <ChoiceCard
          selected={value === "carer"}
          onSelect={() => onChange("carer")}
          title="A carer or family member"
          body="For unpaid family and community carers aged 18+, including former and bereaved carers."
        />
        <ChoiceCard
          selected={value === "both"}
          onSelect={() => onChange("both")}
          title="Both"
          body="Join both networks. What you share in one stays separate from the other."
        />
      </div>
    </div>
  );
}

// ── Age check (carers network is 18+) ────────────────────────────────────
export function StepCarerAge({
  birthYear, onBirthYear, carer, patchCarer,
}: {
  birthYear: string;
  onBirthYear: (v: string) => void;
  carer: CarerDraft;
  patchCarer: (p: Partial<CarerDraft>) => void;
}) {
  const age = ageFromBirthYear(birthYear);
  const under18 = age !== null && age < 18;
  return (
    <div>
      <div className="text-terracotta mb-3"><Ubuntu size={48} /></div>
      <StepHeader
        kicker="Carers network"
        title="The carers network is for adults."
        body="We'll use your birth year to check, and we keep it private."
      />
      <Field label="Birth year">
        <Input
          inputMode="numeric"
          maxLength={4}
          value={birthYear}
          onChange={(e) => onBirthYear(e.target.value.replace(/\D/g, ""))}
          placeholder="e.g. 1988"
        />
      </Field>
      {under18 ? (
        <div className="mt-4 rounded-lg border border-line bg-bone p-4 text-[15px] text-ink2">
          <p className="text-ink font-medium">Thank you for everything you do.</p>
          <p className="mt-1">
            The carers network is for people aged 18 and over for now. If you're a young
            carer, a young carers service near you can support you. You can still join
            the lived experience network: go back to "Who are you joining as?" and choose it there.
          </p>
        </div>
      ) : (
        <label className="mt-4 flex items-start gap-3 text-[15px] text-ink">
          <input
            type="checkbox"
            checked={carer.ageAttested}
            onChange={(e) => patchCarer({ ageAttested: e.target.checked })}
            className="mt-1 accent-terracotta"
          />
          I confirm I'm 18 or over.
        </label>
      )}
    </div>
  );
}

// ── Caring context ───────────────────────────────────────────────────────
export function StepCarerContext({ carer, patchCarer }: { carer: CarerDraft; patchCarer: (p: Partial<CarerDraft>) => void }) {
  return (
    <div>
      <StepHeader
        kicker="Your caring"
        title="Tell us a little about your caring."
        body="This helps you find carers in a similar place. It's about you, not the person you care for."
      />
      <div className="space-y-6">
        <fieldset>
          <legend className="eyebrow mb-2">Right now</legend>
          <div role="radiogroup" className="space-y-2">
            {CARING_STATUS_OPTIONS.map((o) => (
              <ChoiceCard key={o.id} selected={carer.status === o.id} onSelect={() => patchCarer({ status: o.id })} title={o.label} />
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="eyebrow mb-2">Your relationship to them</legend>
          <div className="flex flex-wrap gap-2">
            {RELATIONSHIP_OPTIONS.map((o) => (
              <Chip key={o.id} as="button" active={carer.relationship === o.id} onClick={() => patchCarer({ relationship: o.id })}>
                {o.label}
              </Chip>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="eyebrow mb-2">How long you've been caring (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {CARING_DURATION_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                as="button"
                active={carer.duration === o.id}
                onClick={() => patchCarer({ duration: carer.duration === o.id ? "" : o.id })}
              >
                {o.label}
              </Chip>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

// ── Carer tags ───────────────────────────────────────────────────────────
export function StepCarerTags({ carer, patchCarer }: { carer: CarerDraft; patchCarer: (p: Partial<CarerDraft>) => void }) {
  function toggle(id: string) {
    patchCarer({ tags: carer.tags.includes(id) ? carer.tags.filter((t) => t !== id) : [...carer.tags, id] });
  }
  return (
    <div>
      <StepHeader
        kicker="What you're navigating"
        title="What are you dealing with as a carer?"
        body="Pick any that fit. Carers who've been through the same things can find you."
      />
      <div className="flex flex-wrap gap-2">
        {CARER_TAGS.map((t) => (
          <Chip key={t.id} as="button" active={carer.tags.includes(t.id)} onClick={() => toggle(t.id)}>
            {t.label}
          </Chip>
        ))}
      </div>
      <p className="mt-4 text-sm text-ink3">
        There's no space for the person's diagnosis here on purpose. Their health story is theirs to share.
      </p>
    </div>
  );
}

// ── Carer prompts ────────────────────────────────────────────────────────
export function StepCarerPrompts({ carer, patchCarer }: { carer: CarerDraft; patchCarer: (p: Partial<CarerDraft>) => void }) {
  const groups = [
    { title: "Light · any carer can read these", prompts: carerPromptLibrary.light },
    { title: "Deeper · only your Tribe can read these", prompts: carerPromptLibrary.medium },
    { title: "Heavy · only if it feels right · kept private to you", prompts: carerPromptLibrary.heavy },
  ];
  function get(q: string) { return carer.prompts.find((p) => p.question === q)?.answer ?? ""; }
  function setAnswer(q: string, v: string) {
    const next = carer.prompts.filter((p) => p.question !== q);
    if (v.trim()) next.push({ question: q, answer: v });
    patchCarer({ prompts: next });
  }
  const answered = carerPromptsAnswered(carer.prompts);
  return (
    <div>
      <StepHeader
        kicker="Carer prompts"
        title="Answer at least two."
        body="These show in the carers network only. Please leave out the name of the person you care for."
      />
      <div className="space-y-8">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="eyebrow mb-3">{g.title}</p>
            <div className="space-y-4">
              {g.prompts.map((q) => {
                const answer = get(q);
                const nudge = answer.trim() ? carerAnswerNudge(answer) : null;
                return (
                  <Field key={q} label={q}>
                    <Textarea rows={2} maxLength={500} value={answer} onChange={(e) => setAnswer(q, e.target.value)} placeholder="Take your time." />
                    {nudge && (
                      <p className="mt-1.5 text-xs text-ochre flex items-start gap-1.5">
                        <Icon name="shield" size={14} className="mt-px shrink-0" /> {nudge}
                      </p>
                    )}
                  </Field>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-ink3">{answered} answered · at least 2 needed to continue</p>
    </div>
  );
}

// ── Separate presence (both networks) ────────────────────────────────────
export function StepPresence({ optIns, patchOptIns }: { optIns: OptIns; patchOptIns: (p: Partial<OptIns>) => void }) {
  return (
    <div>
      <StepHeader
        kicker="Two networks"
        title="What each network sees."
        body="You're joining both networks. They're kept separate, and you decide if they meet."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-bone p-4">
          <p className="eyebrow">Lived experience network sees</p>
          <ul className="mt-2 space-y-1 text-[15px] text-ink2">
            <li>Your username and photo</li>
            <li>Your experience tags and prompts</li>
            <li>Your diagnosis, only if you chose to share it</li>
          </ul>
        </div>
        <div className="rounded-lg border border-line bg-bone p-4">
          <p className="eyebrow">Carers network sees</p>
          <ul className="mt-2 space-y-1 text-[15px] text-ink2">
            <li>Your username and photo</li>
            <li>Your caring details and carer prompts</li>
            <li>Never your lived experience tags or diagnosis</li>
          </ul>
        </div>
      </div>
      <p className="mt-4 text-sm text-ink2">
        Your username and photo are the same in both, so someone who knows you in one network
        might recognise you in the other.
      </p>

      <fieldset className="mt-6 space-y-3">
        <legend className="eyebrow mb-1">Optional · you can change these later in Settings</legend>
        <label className="flex items-start gap-3 text-[15px] text-ink">
          <input
            type="checkbox"
            checked={optIns.revealMembership}
            onChange={(e) => patchOptIns({ revealMembership: e.target.checked })}
            className="mt-1 accent-terracotta"
          />
          <span>Let each network see that I'm also in the other one.</span>
        </label>
        <label className="flex items-start gap-3 text-[15px] text-ink">
          <input
            type="checkbox"
            checked={optIns.bridges}
            onChange={(e) => patchOptIns({ bridges: e.target.checked })}
            className="mt-1 accent-terracotta"
          />
          <span>Show me shared spaces where both networks talk together, when they open.</span>
        </label>
      </fieldset>
    </div>
  );
}

// ── Carers code of conduct (for existing members joining the carers network;
// new members see these clauses after the general code in onboarding) ─────
export function StepCarerCoC({
  clauses, visited, onVisit, accepted, onAccept,
}: {
  clauses: { id: string; title: string; body: string }[];
  visited: Record<string, boolean>;
  onVisit: (id: string) => void;
  accepted: boolean;
  onAccept: (v: boolean) => void;
}) {
  const allVisited = clauses.every((c) => visited[c.id]);
  return (
    <div>
      <StepHeader
        kicker="Carers code of conduct"
        title="A few extra promises for carers."
        body="Tap each one to read it. They protect the people you care for."
      />
      <ul className="space-y-2">
        {clauses.map((c, i) => {
          const open = !!visited[c.id];
          return (
            <li key={c.id} className="surface overflow-hidden">
              <button onClick={() => onVisit(c.id)} className="w-full px-4 py-3 flex items-center justify-between text-left">
                <div className="flex items-center gap-3">
                  <span className={`h-6 w-6 rounded-full inline-flex items-center justify-center text-xs font-mono ${open ? "bg-forest text-bone" : "bg-line text-ink3"}`}>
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
          checked={accepted}
          onChange={(e) => onAccept(e.target.checked)}
          className="mt-1 accent-terracotta"
        />
        <span>
          I've read each clause and I accept them.
          {!allVisited && <span className="block text-xs mt-0.5">Tap each clause above to enable this checkbox.</span>}
        </span>
      </label>
    </div>
  );
}
