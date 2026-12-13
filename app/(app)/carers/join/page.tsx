"use client";

// Existing members joining the carers network. Runs only the carer steps;
// everything from their original onboarding (identity, roots, photo, ID
// check, general code of conduct) is already done.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useSession } from "@/lib/hooks/useSession";
import { useAppFlag } from "@/lib/hooks/useAppFlag";
import { useActiveNetwork } from "@/lib/networks";
import { draftBelongsTo } from "@/lib/localDrafts";
import { queueAccountEmail } from "@/lib/email-queue";
import { validateMeaningful, getPromptValidationRule, defaultPromptVisibility } from "@/lib/validation";
import { carerPromptLibrary, carerCodeOfConduct, CARER_COC_VERSION } from "@/lib/carers/content";
import {
  StepCarerAge, StepCarerContext, StepCarerTags, StepCarerPrompts, StepPresence, StepCarerCoC,
  EMPTY_CARER, EMPTY_OPTINS, ageFromBirthYear, carerPromptsAnswered,
  type CarerDraft, type OptIns,
} from "@/app/onboarding/carer-steps";

type JoinStep = "age" | "context" | "tags" | "prompts" | "presence" | "coc";
const STEPS: JoinStep[] = ["age", "context", "tags", "prompts", "presence", "coc"];
const DRAFT_KEY = "ct_join_carers_v1";

export default function JoinCarersPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { userId, profile, loading } = useSession();
  const { networks, setNetwork } = useActiveNetwork();
  const { data: carersOpen, isLoading: flagLoading } = useAppFlag("carers_network_enabled");

  const [i, setI] = React.useState(0);
  const [birthYear, setBirthYear] = React.useState("");
  const [carer, setCarer] = React.useState<CarerDraft>(EMPTY_CARER);
  const [optIns, setOptIns] = React.useState<OptIns>(EMPTY_OPTINS);
  const [visited, setVisited] = React.useState<Record<string, boolean>>({});
  const [accepted, setAccepted] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  // Restore a half-finished draft, but only this account's; prefill birth year from the profile
  const [restored, setRestored] = React.useState(false);
  React.useEffect(() => {
    if (!userId || restored) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      const d = raw ? JSON.parse(raw) : null;
      if (d && draftBelongsTo(d, userId)) {
        setCarer({ ...EMPTY_CARER, ...(d.carer ?? {}) });
        setOptIns({ ...EMPTY_OPTINS, ...(d.optIns ?? {}) });
        if (typeof d.i === "number") setI(Math.min(STEPS.length - 1, Math.max(0, d.i)));
      } else if (d) {
        localStorage.removeItem(DRAFT_KEY);
      }
    } catch {}
    setRestored(true);
  }, [userId, restored]);
  React.useEffect(() => {
    if ((profile as any)?.birth_year && !birthYear) setBirthYear(String((profile as any).birth_year));
  }, [profile, birthYear]);
  React.useEffect(() => {
    if (!restored || !userId) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ carer, optIns, i, ownerId: userId })); } catch {}
  }, [carer, optIns, i, restored, userId]);

  const step = STEPS[i];
  const canContinue = (() => {
    switch (step) {
      case "age": { const a = ageFromBirthYear(birthYear); return a !== null && a >= 18 && carer.ageAttested; }
      case "context": return !!carer.status && !!carer.relationship;
      case "tags": return true;
      case "prompts": return carerPromptsAnswered(carer.prompts) >= 2;
      case "presence": return true;
      case "coc": return accepted;
    }
  })();

  async function finish() {
    setSaving(true);
    setErr(null);
    try {
      const supa = getSupabaseBrowser();
      if (!supa || !userId) throw new Error("Please sign in again.");

      const year = parseInt(birthYear, 10);
      if (Number.isFinite(year) && year !== (profile as any)?.birth_year) {
        const { error } = await (supa as any).from("profiles").update({ birth_year: year }).eq("id", userId);
        if (error) throw error;
      }

      const { error: joinError } = await (supa as any).rpc("complete_network_onboarding", {
        p_network: "carers",
        p_coc_version: CARER_COC_VERSION,
        p_clauses: carerCodeOfConduct.map((c) => c.id).filter((id) => visited[id]),
        p_presence: {
          caring_status: carer.status,
          relationship: carer.relationship,
          caring_duration: carer.duration,
          carer_tags: carer.tags,
          tags_visibility: "public",
          age_attested: carer.ageAttested,
        },
        p_optins: {
          discoverable_cross_network: optIns.crossDiscovery,
          bridge_opt_in: optIns.bridges,
          reveal_membership_to_other_network: optIns.revealMembership,
        },
      });
      if (joinError) throw joinError;

      const prompts = carer.prompts.filter((p) =>
        validateMeaningful(p.answer, getPromptValidationRule(p.question, carerPromptLibrary)).ok
      );
      await (supa as any).from("profile_prompts").delete().eq("user_id", userId).eq("network", "carers").is("media_path", null);
      if (prompts.length > 0) {
        await (supa as any).from("profile_prompts").insert(
          prompts.map((p, n) => ({
            user_id: userId,
            prompt_id: `carer_${n}`,
            question: p.question,
            answer: p.answer.trim(),
            visibility: defaultPromptVisibility(p.question, carerPromptLibrary),
            network: "carers",
          }))
        );
      }

      // Welcome email (fire-and-forget; a failed send never blocks joining)
      const { data: { session } } = await (supa as any).auth.getSession();
      if (session?.user?.email) {
        queueAccountEmail({ userId, toEmail: session.user.email, template: "welcome_carers" });
      }

      try { localStorage.removeItem(DRAFT_KEY); } catch {}
      await qc.invalidateQueries({ queryKey: ["my_networks"] });
      await qc.invalidateQueries({ queryKey: ["session"] });
      setNetwork("carers");
      router.push("/carers/home");
    } catch (e: any) {
      setErr(e?.message ?? "We couldn't finish joining the carers network.");
      setSaving(false);
    }
  }

  if (loading || flagLoading) {
    return <div className="flex justify-center py-20"><div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" /></div>;
  }
  if (networks.includes("carers")) {
    return (
      <div className="max-w-prose">
        <h1 className="font-display text-3xl">You're already in the carers network.</h1>
        <Link href="/carers/home" className="inline-block mt-4"><Button>Go to carers home</Button></Link>
      </div>
    );
  }
  if (!carersOpen) {
    return (
      <div className="max-w-prose">
        <h1 className="font-display text-3xl">The carers network isn't open yet.</h1>
        <p className="text-ink2 mt-2">We'll let members know when it is.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs text-ink3 font-mono mb-2">Joining the carers network · Step {i + 1} of {STEPS.length}</p>
      <div className="h-1 w-full bg-line mb-8">
        <div className="h-1 bg-terracotta transition-all duration-300" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
      </div>

      {step === "age" && (
        <StepCarerAge birthYear={birthYear} onBirthYear={setBirthYear} carer={carer} patchCarer={(p) => setCarer((c) => ({ ...c, ...p }))} />
      )}
      {step === "context" && <StepCarerContext carer={carer} patchCarer={(p) => setCarer((c) => ({ ...c, ...p }))} />}
      {step === "tags" && <StepCarerTags carer={carer} patchCarer={(p) => setCarer((c) => ({ ...c, ...p }))} />}
      {step === "prompts" && <StepCarerPrompts carer={carer} patchCarer={(p) => setCarer((c) => ({ ...c, ...p }))} />}
      {step === "presence" && <StepPresence optIns={optIns} patchOptIns={(p) => setOptIns((o) => ({ ...o, ...p }))} />}
      {step === "coc" && (
        <StepCarerCoC
          clauses={carerCodeOfConduct}
          visited={visited}
          onVisit={(id) => setVisited((v) => ({ ...v, [id]: true }))}
          accepted={accepted}
          onAccept={setAccepted}
        />
      )}

      {err && <p className="mt-6 text-sm text-crisis">{err}</p>}

      <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-4">
        <button
          onClick={() => setI((n) => Math.max(0, n - 1))}
          disabled={i === 0}
          className="text-sm text-ink2 disabled:text-ink3 inline-flex items-center gap-1"
        >
          <Icon name="arrowLeft" size={14} /> Back
        </button>
        {i < STEPS.length - 1 ? (
          <Button onClick={() => setI((n) => n + 1)} disabled={!canContinue}>
            Continue <Icon name="arrow" size={14} />
          </Button>
        ) : (
          <Button onClick={finish} disabled={!canContinue || saving}>
            {saving ? "Joining…" : "Join the carers network"} <Icon name="arrow" size={14} />
          </Button>
        )}
      </div>
    </div>
  );
}
