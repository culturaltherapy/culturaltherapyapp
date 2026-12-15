"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession, useRefreshSession } from "@/lib/hooks/useSession";
import { useUserPrompts, type PromptAnswer } from "@/lib/hooks/useMyPrompts";
import { PromptMediaView } from "@/components/profile/PromptMediaView";
import { VoiceRecorder } from "@/components/profile/VoiceRecorder";
import {
  baseMime, checkPromptMedia, kindForFile, removePromptMedia, uploadPromptMedia,
  type PromptMediaKind,
} from "@/lib/hooks/usePromptMedia";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { saveLivedExperiencePresence } from "@/lib/presence";
import { shrinkImage } from "@/lib/shrinkImage";
import {
  experienceTagPool,
  promptLibrary,
  LANGUAGE_OPTIONS,
  HERITAGE_OPTIONS,
  COUNTRY_OPTIONS,
  CITIES_BY_COUNTRY,
  SOCIAL_PLATFORMS,
} from "@/lib/mock-data";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea, Select } from "@/components/ui/Field";
import { Chip } from "@/components/ui/Chip";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { LanguagePicker } from "@/components/ui/LanguagePicker";
import { TagPicker } from "@/components/ui/TagPicker";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { validateMeaningful, validateShortLabel, defaultPromptVisibility, getPromptValidationRule } from "@/lib/validation";
import { useMyNetworks, type NetworkKind } from "@/lib/networks";
import { ACADEMY_VISIBLE } from "@/lib/features";
import { useCarerPresence, useSaveCarerPresence, type CarerPresence } from "@/lib/hooks/useCarerPresence";
import {
  carerPromptLibrary, carerAnswerNudge, CARER_TAGS, CARING_STATUS_OPTIONS, RELATIONSHIP_OPTIONS,
  CARING_DURATION_OPTIONS, labelFor,
} from "@/lib/carers/content";
import { useProfileMedia } from "@/lib/hooks/useProfileMedia";
import { MediaUploader } from "@/components/media/MediaUploader";
import { MediaGallery } from "@/components/media/MediaGallery";
import { useMyPrivateProfile, useUpdatePrivateProfile } from "@/lib/hooks/usePrivateProfile";

type SectionKey =
  | "avatar"
  | "identity"
  | "bio"
  | "media"
  | "roots"
  | "experience"
  | "diagnosis"
  | "prompts"
  | "caring"
  | "carerPrompts"
  | "social"
  | "contact"
  | "reactions";

// DESCENT_OPTIONS removed — RootsEditor now uses TagPicker with the
// comprehensive HERITAGE_OPTIONS list from lib/mock-data.ts.

// COUNTRY_OPTIONS is now imported from @/lib/mock-data — full list of all
// UN-recognised countries. City picker reads from CITIES_BY_COUNTRY by name.

export default function EditProfile() {
  const router = useRouter();
  const refreshSession = useRefreshSession();
  const { userId, profile, loading } = useSession();
  // Lived experience and carer prompts are edited (and saved) separately so
  // one network's answers can never be overwritten by, or moved into, the other.
  const { data: prompts = [], refetch: refetchPrompts, isSuccess: promptsLoaded } = useUserPrompts(userId, "lived_experience");
  const { data: carerPrompts = [], refetch: refetchCarerPrompts, isSuccess: carerPromptsLoaded } = useUserPrompts(userId, "carers");
  // The prompt editors start from the saved answers, so they only open once
  // those have loaded, and start again after each save (a section opened
  // from a link used to show an empty editor, and saving it removed answers)
  const promptsKey = (list: PromptAnswer[]) => list.map((p) => `${p.id}:${p.media?.path ?? ""}`).join(",");
  const { data: networks = [] } = useMyNetworks();
  const inLivedExperience = networks.length === 0 || networks.includes("lived_experience");
  const inCarers = networks.includes("carers");
  const { data: carerPresence } = useCarerPresence(inCarers ? userId : null);
  const { data: media = [], refetch: refetchMedia } = useProfileMedia(userId);
  const [openSection, setOpenSection] = React.useState<SectionKey | null>(null);

  // /profile/edit?section=prompts opens that section and scrolls to it
  React.useEffect(() => {
    if (loading) return;
    const want = new URLSearchParams(window.location.search).get("section") as SectionKey | null;
    if (!want) return;
    setOpenSection(want);
    requestAnimationFrame(() => {
      document.getElementById(`edit-${want}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [loading]);
  const [, forceRefresh] = React.useReducer((x) => x + 1, 0);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!userId || !profile) {
    return (
      <div className="py-20 text-center">
        <p className="font-display text-xl">Not signed in.</p>
        <Link href="/signin" className="mt-3 inline-block text-terracotta hover:underline">Sign in</Link>
      </div>
    );
  }

  function toggle(s: SectionKey) {
    setOpenSection((cur) => (cur === s ? null : s));
  }

  async function reload() {
    // Force the session/profile to refetch — easiest is a soft route refresh
    router.refresh();
    await refreshSession();
    await refetchPrompts();
    await refetchCarerPrompts();
    await refetchMedia();
    forceRefresh();
  }

  return (
    <div>
      <Link href="/profile" className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> Back to my profile
      </Link>

      <header className="mt-3">
        <p className="eyebrow">Editing profile</p>
        <h1 className="font-display text-4xl sm:text-5xl mt-1 leading-tight max-w-[20ch]">
          What do you want others to see?
        </h1>
        <p className="text-ink2 mt-2 max-w-prose">
          Each section saves on its own. Open one, make a change, save.
        </p>
      </header>

      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        <SectionCard
          title="Avatar"
          summary={(profile as any).avatar_url ? "Photo set" : "No photo yet"}
          id="edit-avatar"
          open={openSection === "avatar"}
          onToggle={() => toggle("avatar")}
        >
          <AvatarEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Identity"
          summary={[
            profile.alias && `@${profile.alias}`,
            (profile as any).pronouns,
            (profile as any).birth_year ? `Age ${new Date().getFullYear() - (profile as any).birth_year}` : null,
            [profile.city, profile.country].filter(Boolean).join(", "),
          ].filter(Boolean).join(" · ")}
          id="edit-identity"
          open={openSection === "identity"}
          onToggle={() => toggle("identity")}
        >
          <IdentityEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Biography"
          summary={
            (profile as any).bio
              ? `${(profile as any).bio.slice(0, 60)}${(profile as any).bio.length > 60 ? "…" : ""}`
              : "Not set yet — add a few sentences about who you are."
          }
          id="edit-bio"
          open={openSection === "bio"}
          onToggle={() => toggle("bio")}
        >
          <BioEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Photos & videos"
          summary={`${media.length} item${media.length === 1 ? "" : "s"}`}
          id="edit-media"
          open={openSection === "media"}
          onToggle={() => toggle("media")}
        >
          <div className="space-y-5">
            <MediaUploader existing={media} ownerId={userId} />
            {media.length > 0 && (
              <div>
                <p className="eyebrow mb-2">Your gallery — hover to reorder or delete</p>
                <MediaGallery items={media} ownerId={userId} canEdit />
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard
          title="Roots"
          summary={`${((profile as any).descent ?? []).length} heritage · ${((profile as any).languages ?? []).length} languages`}
          id="edit-roots"
          open={openSection === "roots"}
          onToggle={() => toggle("roots")}
        >
          <RootsEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        {inLivedExperience && (<>
        <SectionCard
          title="Lived experience"
          summary={`${((profile as any).experience_tags ?? []).length} tags`}
          id="edit-experience"
          open={openSection === "experience"}
          onToggle={() => toggle("experience")}
        >
          <ExperienceEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Self-description"
          summary={(profile as any).diagnosis ? `${(profile as any).diagnosis} · ${(profile as any).diagnosis_visibility ?? "private"}` : "Optional · private by default"}
          id="edit-diagnosis"
          open={openSection === "diagnosis"}
          onToggle={() => toggle("diagnosis")}
        >
          <DiagnosisEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Prompts"
          summary={`${prompts.length} answered`}
          id="edit-prompts"
          open={openSection === "prompts"}
          onToggle={() => toggle("prompts")}
        >
          {!promptsLoaded ? <p className="text-sm text-ink3">Loading…</p> : <PromptsEditor
            key={promptsKey(prompts)}
            userId={userId}
            existing={prompts}
            network="lived_experience"
            library={promptLibrary}
            onSaved={reload}
          />}
        </SectionCard>
        </>)}

        {inCarers && (<>
        <SectionCard
          title="Your caring"
          summary={carerPresence
            ? [labelFor(CARING_STATUS_OPTIONS, carerPresence.status), `${carerPresence.tags.length} tags`].join(" · ")
            : "Carers network"}
          id="edit-caring"
          open={openSection === "caring"}
          onToggle={() => toggle("caring")}
        >
          {carerPresence
            ? <CarerDetailsEditor userId={userId} presence={carerPresence} onSaved={reload} />
            : <p className="text-sm text-ink3">Loading…</p>}
        </SectionCard>

        <SectionCard
          title="Carer prompts"
          summary={`${carerPrompts.length} answered · carers network only`}
          id="edit-carerPrompts"
          open={openSection === "carerPrompts"}
          onToggle={() => toggle("carerPrompts")}
        >
          {!carerPromptsLoaded ? <p className="text-sm text-ink3">Loading…</p> : <PromptsEditor
            key={promptsKey(carerPrompts)}
            userId={userId}
            existing={carerPrompts}
            network="carers"
            library={carerPromptLibrary}
            onSaved={reload}
          />}
        </SectionCard>
        </>)}

        <SectionCard
          title="Social links"
          summary={`${((profile as any).social_links ?? []).length} linked`}
          id="edit-social"
          open={openSection === "social"}
          onToggle={() => toggle("social")}
        >
          <SocialLinksEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Contact preferences"
          summary={[
            (profile as any).accepts_tribe_requests !== false && "Tribe",
            (profile as any).accepts_dms !== false && "DMs"
          ].filter(Boolean).join(" · ") || "All off"}
          id="edit-contact"
          open={openSection === "contact"}
          onToggle={() => toggle("contact")}
        >
          <ContactEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>

        <SectionCard
          title="Likes & comments"
          summary={(() => {
            const flags = [
              (profile as any).allow_wall_likes !== false,
              (profile as any).allow_wall_comments !== false,
              (profile as any).allow_media_likes !== false,
              (profile as any).allow_media_comments !== false,
              (profile as any).allow_prompt_likes !== false,
              (profile as any).allow_prompt_comments !== false,
            ];
            const on = flags.filter(Boolean).length;
            if (on === 6) return "All reactions on";
            if (on === 0) return "All reactions off";
            return `${on} of 6 enabled`;
          })()}
          id="edit-reactions"
          open={openSection === "reactions"}
          onToggle={() => toggle("reactions")}
        >
          <ReactionsEditor userId={userId} profile={profile} onSaved={reload} />
        </SectionCard>
      </ul>
    </div>
  );
}

// ── Section wrapper ──────────────────────────────────────────────────────────

function SectionCard({
  title, summary, open, onToggle, children, id,
}: {
  title: string; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode; id?: string;
}) {
  return (
    <li id={id} className={`surface p-5 scroll-mt-24 ${open ? "sm:col-span-2" : ""}`}>
      <button onClick={onToggle} className="w-full text-left">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl">{title}</h2>
          <span className="text-terracotta text-sm">
            {open ? "Close" : "Edit →"}
          </span>
        </div>
        <p className="text-ink2 text-sm mt-1 truncate">{summary || "—"}</p>
      </button>
      {open && (
        <div className="mt-4 pt-4 border-t border-line">
          {children}
        </div>
      )}
    </li>
  );
}

// ── Editors ──────────────────────────────────────────────────────────────────

function AvatarEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const currentUrl = profile.avatar_url ?? null;

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      // Shrink phone photos (often several MB) before uploading
      const img = await shrinkImage(file);
      const ext = (img.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
      const path = `${userId}/avatar.${ext}`;
      const { error: uploadError } = await supa.storage
        .from("avatars")
        .upload(path, img, { upsert: true, contentType: img.type });
      if (uploadError) throw uploadError;
      const { data } = supa.storage.from("avatars").getPublicUrl(path);
      const url = `${data.publicUrl}?v=${Date.now()}`;
      const { error: updateError } = await supa.from("profiles")
        .update({ avatar_url: url })
        .eq("id", userId);
      if (updateError) throw updateError;
      onSaved();
    } catch (e: any) {
      setErr(e?.message ?? "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-5">
        <Avatar
          name={profile.alias ?? "?"}
          color={(profile as any).avatar_color}
          src={currentUrl}
          size={96}
        />
        <label className="inline-flex items-center gap-2 rounded-md border border-line bg-bone px-4 py-2.5 text-sm cursor-pointer hover:bg-ink/5">
          <Icon name="camera" size={16} />
          {currentUrl ? "Replace photo" : "Choose photo"}
          <input type="file" accept="image/*" className="hidden" onChange={onPick} disabled={busy} />
        </label>
      </div>
      {busy && <p className="mt-3 text-sm text-ink3">Uploading…</p>}
      {err && <p className="mt-3 text-sm text-crisis">{err}</p>}
    </div>
  );
}

function IdentityEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const thisYear = new Date().getFullYear();
  const { data: priv } = useMyPrivateProfile();
  const updatePrivate = useUpdatePrivateProfile();

  const [realName, setRealName] = React.useState("");
  React.useEffect(() => {
    if (priv?.real_name != null) setRealName(priv.real_name);
  }, [priv?.real_name]);

  const [alias, setAlias] = React.useState(profile.alias ?? "");
  const [pronouns, setPronouns] = React.useState(profile.pronouns ?? "");
  const [birthYear, setBirthYear] = React.useState<string>(
    profile.birth_year != null ? String(profile.birth_year) : "",
  );
  const [country, setCountry] = React.useState(profile.country ?? "");
  const [city, setCity] = React.useState(profile.city ?? "");

  const citiesForCountry = CITIES_BY_COUNTRY[country] ?? [];
  function onCountryChange(newCountry: string) {
    const validCities = CITIES_BY_COUNTRY[newCountry] ?? [];
    const stillValid = city && validCities.includes(city);
    setCountry(newCountry);
    if (!stillValid) setCity("");
  }

  const parsedBirthYear = (() => {
    const n = parseInt(birthYear, 10);
    return Number.isFinite(n) && n >= 1900 && n <= thisYear ? n : null;
  })();

  const realNameValid = validateShortLabel(realName, { min: 2, max: 80, label: "Real name" });
  const usernameValid = validateShortLabel(alias, { min: 2, max: 24, label: "Username" });
  const canSave = realNameValid.ok && usernameValid.ok;

  // Pre-save side-effect: write real_name to the private table
  const beforeSave = React.useCallback(async () => {
    await updatePrivate.mutateAsync({ real_name: realName.trim() });
  }, [updatePrivate, realName]);

  return (
    <SaveForm
      userId={userId}
      patch={{
        alias: alias.trim(),
        pronouns: pronouns.trim() || null,
        birth_year: parsedBirthYear,
        country,
        city: city.trim() || null,
      }}
      onSaved={onSaved}
      disabled={!canSave}
      beforeSave={beforeSave}
    >
      <Field
        label="Real name"
        required
        hint="Private — only admins can see this. Used for safeguarding."
        error={realName.trim().length === 0 || realNameValid.ok ? undefined : realNameValid.reason}
      >
        <Input
          value={realName}
          onChange={(e) => setRealName(e.target.value)}
          maxLength={80}
          autoComplete="name"
          placeholder="Your first and last name"
        />
      </Field>
      <Field
        label="Username"
        required
        hint="Public — this is what others see."
        error={alias.trim().length === 0 || usernameValid.ok ? undefined : usernameValid.reason}
      >
        <Input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={24} placeholder="e.g. yaa.o" />
      </Field>
      <Field label="Pronouns (optional)">
        <Input value={pronouns} onChange={(e) => setPronouns(e.target.value)} />
      </Field>
      <Field label="Year of birth (optional)" hint="We display age, not date.">
        <Input
          type="number"
          inputMode="numeric"
          value={birthYear}
          onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
          min={1900}
          max={thisYear}
          placeholder={`e.g. ${thisYear - 28}`}
        />
      </Field>
      <Field label="Country" hint="Type to search any country.">
        <SearchableSelect
          value={country}
          onChange={onCountryChange}
          options={COUNTRY_OPTIONS}
          placeholder="Type to search — e.g. United Kingdom, Ghana, Brazil…"
        />
      </Field>
      <Field
        label="City (optional)"
        hint={
          !country
            ? "Pick a country first."
            : citiesForCountry.length > 0
              ? `Pick from the list — these match ${country}.`
              : "Type your city."
        }
      >
        {!country ? (
          <Input value="" disabled placeholder="Select a country above first" />
        ) : citiesForCountry.length > 0 ? (
          <Select value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="">— Choose your city (optional) —</option>
            {citiesForCountry.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
        ) : (
          <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. London" />
        )}
      </Field>
    </SaveForm>
  );
}

function BioEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [bio, setBio] = React.useState<string>(profile.bio ?? "");

  const trimmed = bio.trim();
  const validation = trimmed.length === 0
    ? { ok: true as const }
    : validateMeaningful(trimmed, { minChars: 30, minWords: 8, label: "Bio" });

  return (
    <SaveForm
      userId={userId}
      patch={{ bio: trimmed.length === 0 ? null : trimmed }}
      onSaved={onSaved}
      disabled={!validation.ok}
    >
      <Field
        label="A few sentences about you"
        hint="30–400 characters. This is the first thing people read on your profile."
        error={validation.ok ? undefined : validation.reason}
      >
        <Textarea
          rows={5}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={400}
          placeholder="e.g. Therapist-in-training, second-gen Ghanaian, still figuring out home. Sundays are sacred."
        />
        <div className="mt-1 text-xs text-ink3 text-right">{bio.length}/400</div>
      </Field>
    </SaveForm>
  );
}

function RootsEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [descent, setDescent] = React.useState<string[]>(profile.descent ?? []);
  const [languages, setLanguages] = React.useState<string[]>(profile.languages ?? []);
  const [languagesUnderstood, setLanguagesUnderstood] = React.useState<string[]>(
    profile.languages_understood ?? []
  );

  function toggle(arr: string[], v: string, setter: (a: string[]) => void) {
    setter(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  }

  return (
    <SaveForm
      userId={userId}
      patch={{ descent, languages, languages_understood: languagesUnderstood }}
      onSaved={onSaved}
      disabled={descent.length === 0}
    >
      <Field
        label="Heritage / descent"
        required
        hint="Add as many as feel right. Mixed heritage is a first-class option."
      >
        <TagPicker
          value={descent}
          onChange={setDescent}
          options={HERITAGE_OPTIONS}
          placeholder="Type to search — e.g. Ghanaian, Trinidadian, Mixed heritage…"
          itemLabel="Heritage"
        />
      </Field>

      <Field label="Languages you speak" hint="The ones you can hold a conversation in.">
        <LanguagePicker
          value={languages}
          onChange={setLanguages}
          placeholder="Type to search — e.g. Twi, Patois…"
        />
      </Field>

      <Field label="Languages you understand (but don't speak)" hint="Languages you can follow even if you'd struggle to reply.">
        <LanguagePicker
          value={languagesUnderstood}
          onChange={setLanguagesUnderstood}
          placeholder="Type to search…"
        />
      </Field>
    </SaveForm>
  );
}

function SocialLinksEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  type Link = { platform: string; url: string };
  const [links, setLinks] = React.useState<Link[]>(
    Array.isArray(profile.social_links) ? profile.social_links : [],
  );
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);

  function update(i: number, patch: Partial<Link>) {
    setLinks((cur) => cur.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function add() {
    setLinks((cur) => [...cur, { platform: "instagram", url: "" }]);
  }
  function remove(i: number) {
    setLinks((cur) => cur.filter((_, idx) => idx !== i));
  }

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const cleaned = links
        .map((l) => ({
          platform: l.platform,
          url: l.url.trim(),
        }))
        .filter((l) => l.url.length > 0);

      // Auto-prepend https:// if user typed a bare domain
      const normalized = cleaned.map((l) => ({
        ...l,
        url: /^https?:\/\//i.test(l.url) ? l.url : `https://${l.url}`,
      }));

      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { error } = await supa.from("profiles").update({ social_links: normalized }).eq("id", userId);
      if (error) throw error;
      setLinks(normalized);
      setSavedAt(Date.now());
      onSaved();
    } catch (e: any) {
      setErr(e?.message ?? "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {links.length === 0 && (
        <p className="text-sm text-ink3">
          Add links to where else you exist online — Instagram, TikTok, your own site.
        </p>
      )}

      {links.map((l, i) => (
        <div key={i} className="flex gap-2 items-end">
          <div className="w-36">
            <Field label={i === 0 ? "Platform" : ""}>
              <Select value={l.platform} onChange={(e) => update(i, { platform: e.target.value })}>
                {SOCIAL_PLATFORMS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex-1">
            <Field label={i === 0 ? "URL or @handle" : ""}>
              <Input
                value={l.url}
                onChange={(e) => update(i, { url: e.target.value })}
                placeholder="e.g. instagram.com/yaa.o or @yaa.o"
              />
            </Field>
          </div>
          <button
            type="button"
            onClick={() => remove(i)}
            className="text-xs text-ink3 hover:text-crisis whitespace-nowrap pb-3"
          >
            Remove
          </button>
        </div>
      ))}

      <button type="button" onClick={add} className="text-sm text-terracotta hover:underline">
        + Add a link
      </button>

      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex items-center gap-3 pt-2">
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save links"}
        </Button>
        {savedAt && !busy && <span className="text-xs text-forest">✓ Saved</span>}
      </div>
    </div>
  );
}

function ExperienceEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [tags, setTags] = React.useState<string[]>(profile.experience_tags ?? []);
  const [custom, setCustom] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  function toggle(v: string) {
    setTags((cur) => cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
  }

  function addCustom() {
    const v = custom.trim();
    const r = validateShortLabel(v, { min: 2, max: 40, label: "Tag" });
    if (!r.ok) { setErr(r.reason); return; }
    if (tags.some((t) => t.toLowerCase() === v.toLowerCase())) {
      setErr("Already added."); return;
    }
    setErr(null);
    setTags([...tags, v]);
    setCustom("");
  }

  const customTags = tags.filter((t) => !experienceTagPool.includes(t));

  return (
    <SaveForm
      userId={userId}
      patch={{}}
      saveWith={(supa) => saveLivedExperiencePresence(supa, userId, { experienceTags: tags })}
      onSaved={onSaved}
    >
      <Field label="Touchpoints" hint="Pick what you want a Tribe to recognise.">
        {customTags.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {customTags.map((t) => (
              <Chip key={t} as="button" active onClick={() => toggle(t)}>{t} ×</Chip>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {experienceTagPool.map((t) => (
            <Chip key={t} as="button" active={tags.includes(t)} onClick={() => toggle(t)}>{t}</Chip>
          ))}
        </div>
      </Field>
      <Field label="Other (add your own)" hint="Something not listed? Add it as a tag.">
        <div className="flex gap-2">
          <Input
            value={custom}
            onChange={(e) => { setCustom(e.target.value); setErr(null); }}
            placeholder="e.g. Adopted, Late-diagnosed ADHD, Returnee…"
            maxLength={40}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }}
          />
          <Button size="sm" variant="outline" onClick={addCustom} disabled={custom.trim().length < 2}>
            Add
          </Button>
        </div>
        {err && <p className="mt-2 text-xs text-crisis">{err}</p>}
      </Field>
    </SaveForm>
  );
}

function DiagnosisEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [diagnosis, setDiagnosis] = React.useState(profile.diagnosis ?? "");
  const [visible, setVisible] = React.useState(profile.diagnosis_visibility === "tribe");
  return (
    <SaveForm
      userId={userId}
      patch={{}}
      saveWith={(supa) => saveLivedExperiencePresence(supa, userId, {
        diagnosis: diagnosis.trim() || null,
        diagnosisVisibility: visible ? "tribe" : "private",
      })}
      onSaved={onSaved}
    >
      <Field label="Diagnosis (optional)">
        <Input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
      </Field>
      <label className="mt-2 inline-flex items-center gap-2 text-sm text-ink2">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="accent-terracotta" />
        Show this to my Tribe
      </label>
    </SaveForm>
  );
}

function ContactEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [tribe, setTribe] = React.useState(profile.accepts_tribe_requests !== false);
  const [dms, setDms] = React.useState(profile.accepts_dms !== false);
  const [emailOnDm, setEmailOnDm] = React.useState((profile as any).email_on_dm !== false);
  const [showViews, setShowViews] = React.useState((profile as any).show_profile_views !== false);
  const [readReceipts, setReadReceipts] = React.useState((profile as any).show_read_receipts !== false);
  const [waves, setWaves] = React.useState((profile as any).accepts_waves !== false);
  const [emailOnTribe, setEmailOnTribe] = React.useState((profile as any).email_on_tribe_activity !== false);
  const [emailOnConnections, setEmailOnConnections] = React.useState((profile as any).email_on_connections !== false);
  const [emailOnReplies, setEmailOnReplies] = React.useState((profile as any).email_on_replies !== false);
  const [emailOnLikesComments, setEmailOnLikesComments] = React.useState((profile as any).email_on_likes_comments !== false);
  const [calls, setCalls] = React.useState(profile.accepts_calls === true);
  const [video, setVideo] = React.useState(profile.accepts_video === true);
  const [visibility, setVisibility] = React.useState<"public" | "tribe" | "private">(
    (profile.connections_visibility ?? "tribe") as any,
  );
  const isPeerSupporter = profile.is_peer_supporter === true;
  const isModerator = (profile as any).is_moderator === true;
  // Moderators get the same call/video capabilities as peer supporters so they
  // can step in on crisis or escalation calls without finishing the Academy.
  const canAcceptCalls = isPeerSupporter || isModerator;

  return (
    <SaveForm
      userId={userId}
      patch={{
        accepts_tribe_requests: tribe,
        accepts_dms: dms,
        email_on_dm: emailOnDm,
        show_profile_views: showViews,
        show_read_receipts: readReceipts,
        accepts_waves: waves,
        email_on_tribe_activity: emailOnTribe,
        email_on_connections: emailOnConnections,
        email_on_replies: emailOnReplies,
        email_on_likes_comments: emailOnLikesComments,
        accepts_calls: canAcceptCalls ? calls : false,
        accepts_video: canAcceptCalls ? video : false,
        connections_visibility: visibility,
      }}
      onSaved={onSaved}
    >
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm text-ink2">
          <input type="checkbox" checked={tribe} onChange={(e) => setTribe(e.target.checked)} className="accent-terracotta" />
          Accept Tribe requests
        </label>
        <label className="flex items-start gap-2 text-sm text-ink2">
          <input type="checkbox" checked={waves} onChange={(e) => setWaves(e.target.checked)} className="accent-terracotta mt-1" />
          <span>
            Let people wave at me
            <span className="block text-xs text-ink3">A wave is a friendly hello from someone you&apos;re not connected with yet.</span>
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm text-ink2">
          <input type="checkbox" checked={dms} onChange={(e) => setDms(e.target.checked)} className="accent-terracotta" />
          Accept direct messages from connections
        </label>
        <label className="flex items-start gap-2 text-sm text-ink2">
          <input type="checkbox" checked={readReceipts} onChange={(e) => setReadReceipts(e.target.checked)} className="accent-terracotta mt-1" />
          <span>
            Read receipts
            <span className="block text-xs text-ink3">
              People see &quot;Seen&quot; when you&apos;ve read their message. Turn this off and you won&apos;t see when others have read yours either.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-ink2">
          <input type="checkbox" checked={showViews} onChange={(e) => setShowViews(e.target.checked)} className="accent-terracotta mt-1" />
          <span>
            Show who viewed my profile, and let others see when I view theirs
            <span className="block text-xs text-ink3">
              {isModerator
                ? "As a moderator, your visits to other profiles are never shown."
                : "Turn this off to browse privately. You then won't see who viewed you either."}
            </span>
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm text-ink2">
          <input type="checkbox" checked={emailOnDm} onChange={(e) => setEmailOnDm(e.target.checked)} className="accent-terracotta" />
          Email me when I get a new message
          <span className="text-xs text-ink3">(once per thread per 15 min)</span>
        </label>
      </div>

      <div className="mt-5 pt-4 border-t border-line">
        <p className="eyebrow mb-2">Email notifications</p>
        <p className="text-sm text-ink2 mb-2">Which activity should also email you, on top of showing up in your notifications bell?</p>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-ink2">
            <input type="checkbox" checked={emailOnTribe} onChange={(e) => setEmailOnTribe(e.target.checked)} className="accent-terracotta" />
            Tribe activity (requests, invitations, acceptances)
          </label>
          <label className="flex items-center gap-2 text-sm text-ink2">
            <input type="checkbox" checked={emailOnConnections} onChange={(e) => setEmailOnConnections(e.target.checked)} className="accent-terracotta" />
            Connection requests and acceptances
          </label>
          <label className="flex items-center gap-2 text-sm text-ink2">
            <input type="checkbox" checked={emailOnReplies} onChange={(e) => setEmailOnReplies(e.target.checked)} className="accent-terracotta" />
            Replies to your Discussion threads
          </label>
          <label className="flex items-center gap-2 text-sm text-ink2">
            <input type="checkbox" checked={emailOnLikesComments} onChange={(e) => setEmailOnLikesComments(e.target.checked)} className="accent-terracotta" />
            Likes and comments on your posts, photos, and prompts
            <span className="text-xs text-ink3">(at most once per item per hour)</span>
          </label>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-line">
        <p className="eyebrow mb-2">Connections privacy</p>
        <p className="text-sm text-ink2 mb-2">Who can see the list of people you're connected to?</p>
        <div className="space-y-2">
          {[
            { value: "public",  label: "Public — anyone signed in" },
            { value: "tribe",   label: "Members of my Tribes only" },
            { value: "private", label: "Only me" },
          ].map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 text-sm text-ink2">
              <input
                type="radio"
                name="connections_visibility"
                value={opt.value}
                checked={visibility === opt.value}
                onChange={() => setVisibility(opt.value as any)}
                className="accent-terracotta"
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-line">
        <p className="eyebrow mb-2">
          Voice and video — {isModerator ? "moderator" : "peer-supporter"} only
        </p>
        <p className="text-sm text-ink2 mb-3">
          For safeguarding reasons, voice and video calls are only available
          between members who've completed the Peer Support Academy or who are
          assigned moderators. Phone numbers and home addresses should never be
          shared in chat or calls — if you spot someone sharing or asking for
          that, report it from the message menu.
        </p>

        {!canAcceptCalls ? (
          <div className="rounded-md bg-ochre/10 border border-ochre/30 px-3 py-3 text-sm">
            <p className="text-ink2">
              {ACADEMY_VISIBLE ? (
                <>
                  To turn these on, complete the{" "}
                  <Link href="/academy" className="text-terracotta hover:underline">Peer Support Academy</Link>.
                  Once you're accredited, you'll be able to accept voice and video
                  calls from members you've connected with.
                </>
              ) : (
                <>Peer supporter accreditation isn't open yet. Once it is, accredited members will be able to accept voice and video calls from members they've connected with.</>
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-ink2">
              <input type="checkbox" checked={calls} onChange={(e) => setCalls(e.target.checked)} className="accent-terracotta" />
              Accept voice calls (from connected members)
            </label>
            <label className="flex items-center gap-2 text-sm text-ink2">
              <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} className="accent-terracotta" />
              Accept video calls (from connected members)
            </label>
          </div>
        )}
      </div>
    </SaveForm>
  );
}

type PromptLib = { light: string[]; medium: string[]; heavy: string[] };

/** A prompt answer's voice note, picture or video while editing. */
type DraftMedia = {
  kind: PromptMediaKind;
  /** Already saved (unchanged) */
  path?: string;
  mime?: string | null;
  durationS: number | null;
  /** New, not uploaded yet */
  blob?: Blob;
  previewUrl?: string;
};

/**
 * Edits one network's prompts. Saving changes only that network's rows,
 * so lived experience and carer answers never overwrite each other.
 *
 * An answer can be words, or a voice note (up to 5 minutes), picture or
 * video (up to 2 minutes) with an optional caption. Saving updates answers
 * in place, so their likes, comments and files are kept.
 */
function PromptsEditor({ userId, existing, network, library, onSaved }: {
  userId: string;
  existing: PromptAnswer[];
  network: NetworkKind;
  library: PromptLib;
  onSaved: () => void;
}) {
  const isCarers = network === "carers";
  const allQuestions = [...library.light, ...library.medium, ...library.heavy];
  const groups = [
    { label: isCarers ? "Light · any carer can read these" : "Light · any member can read these", questions: library.light },
    { label: "Deeper · only your Tribe can read these", questions: library.medium },
    { label: "Heavy · kept private to you", questions: library.heavy },
  ];
  type Draft = { key: string; id?: string; question: string; answer: string; media: DraftMedia | null; adding: PromptMediaKind | null };
  // Lived experience keeps its original rule; carer prompts use the same rule as joining
  const ruleFor = (q: string) =>
    isCarers ? getPromptValidationRule(q, library) : { minChars: 8, minWords: 2 };

  const newKey = () => Math.random().toString(36).slice(2);
  const initial: Draft[] = existing.length > 0
    ? existing.map((p) => ({
        key: p.id, id: p.id, question: p.question, answer: p.answer, adding: null,
        media: p.media ? { kind: p.media.kind, path: p.media.path, mime: p.media.mime, durationS: p.media.durationS } : null,
      }))
    : [{ key: newKey(), question: allQuestions[0], answer: "", media: null, adding: null }];

  const [drafts, setDrafts] = React.useState<Draft[]>(initial);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [mediaErr, setMediaErr] = React.useState<Record<string, string>>({});

  // Free preview links when leaving
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;
  React.useEffect(() => () => draftsRef.current.forEach((d) => d.media?.previewUrl && URL.revokeObjectURL(d.media.previewUrl)), []);

  function update(key: string, patch: Partial<Draft>) {
    setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }
  function add() {
    // Suggest a question they haven't used yet
    const used = new Set(drafts.map((d) => d.question));
    const next = allQuestions.find((q) => !used.has(q)) ?? allQuestions[0];
    setDrafts((cur) => [...cur, { key: newKey(), question: next, answer: "", media: null, adding: null }]);
  }
  function remove(key: string) {
    setDrafts((cur) => cur.filter((d) => d.key !== key));
  }
  function setMedia(key: string, media: DraftMedia | null) {
    setDrafts((cur) => cur.map((d) => {
      if (d.key !== key) return d;
      if (d.media?.previewUrl) URL.revokeObjectURL(d.media.previewUrl);
      return { ...d, media, adding: null };
    }));
    setMediaErr((m) => { const { [key]: _, ...rest } = m; return rest; });
  }
  async function takeFile(key: string, file: Blob, knownDuration?: number) {
    const kind = kindForFile(file);
    if (!kind) {
      setMediaErr((m) => ({ ...m, [key]: "That file type isn't supported. Use a voice note, a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM)." }));
      return;
    }
    const check = await checkPromptMedia(file, kind, knownDuration);
    if (check.error) { setMediaErr((m) => ({ ...m, [key]: check.error! })); return; }
    setMedia(key, { kind, blob: file, mime: baseMime(file.type), durationS: check.durationS != null ? Math.round(check.durationS) : null, previewUrl: URL.createObjectURL(file) });
  }

  // Answers already saved are kept as they are, even if they're shorter than
  // today's rule (they used to be dropped silently on the next save)
  const savedAnswer = (d: Draft) => existing.find((p) => p.id === d.id)?.answer.trim();
  const needsCheck = (d: Draft) => !d.media && d.answer.trim() !== savedAnswer(d);
  const isValid = (d: Draft) => !needsCheck(d) || validateMeaningful(d.answer, ruleFor(d.question)).ok;
  // Empty answers are left out; anything with words or media is kept
  const hasAnswer = (d: Draft) => !!d.media || d.answer.trim().length > 0;

  async function save() {
    setErr(null);
    if (drafts.some((d) => hasAnswer(d) && !isValid(d))) {
      setErr("Some answers need a little more before they can be saved (see above), or clear them to leave them out.");
      return;
    }
    setBusy(true);
    const uploaded: string[] = [];
    try {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const keep = drafts.filter(hasAnswer);
      const prefix = isCarers ? "carer" : "prompt";
      const stamp = Date.now().toString(36);

      // 1) Upload new files first, so nothing is saved pointing at a missing file
      const media: Record<string, { kind: PromptMediaKind; path: string; mime: string | null; durationS: number | null; size?: number } | null> = {};
      const toUpload = keep.filter((d) => d.media?.blob);
      let n = 0;
      for (const d of keep) {
        if (!d.media) { media[d.key] = null; continue; }
        if (!d.media.blob) { media[d.key] = { kind: d.media.kind, path: d.media.path!, mime: d.media.mime ?? null, durationS: d.media.durationS }; continue; }
        n++;
        const label = d.media.kind === "audio" ? "voice note" : d.media.kind === "image" ? "picture" : "video";
        setProgress(`Uploading ${label}${toUpload.length > 1 ? ` ${n} of ${toUpload.length}` : ""}…`);
        const up = await uploadPromptMedia(userId, d.media.blob, d.media.kind, (pct) =>
          setProgress(`Uploading ${label}${toUpload.length > 1 ? ` ${n} of ${toUpload.length}` : ""}… ${Math.round(pct)}%`));
        uploaded.push(up.path);
        media[d.key] = { kind: d.media.kind, path: up.path, mime: up.mime, durationS: d.media.durationS, size: up.size };
      }
      setProgress("Saving…");

      // 2) Update the answers that already exist, add the new ones
      const fields = (d: Draft) => {
        const m = media[d.key];
        return {
          question: d.question,
          answer: d.answer.trim(),
          visibility: defaultPromptVisibility(d.question, library),
          media_kind: m?.kind ?? null,
          media_path: m?.path ?? null,
          media_mime: m?.mime ?? null,
          media_duration_s: m?.durationS ?? null,
          ...(m?.size != null ? { media_size: m.size } : m ? {} : { media_size: null }),
        };
      };
      for (const d of keep.filter((x) => x.id)) {
        const { error } = await (supa as any).from("profile_prompts").update(fields(d)).eq("id", d.id).eq("user_id", userId);
        if (error) throw error;
      }
      const fresh = keep.filter((x) => !x.id);
      if (fresh.length > 0) {
        const { error } = await (supa as any).from("profile_prompts").insert(
          fresh.map((d, i) => ({ user_id: userId, prompt_id: `${prefix}_${stamp}_${i}`, network, ...fields(d) }))
        );
        if (error) throw error;
      }

      // 3) Remove answers that were taken out or emptied
      const keptIds = new Set(keep.map((d) => d.id).filter(Boolean));
      const gone = existing.filter((p) => !keptIds.has(p.id)).map((p) => p.id);
      if (gone.length > 0) {
        const { error } = await (supa as any).from("profile_prompts").delete().in("id", gone).eq("user_id", userId);
        if (error) throw error;
      }

      // 4) Delete files no answer uses any more
      const stillUsed = new Set(Object.values(media).map((m) => m?.path).filter(Boolean));
      await removePromptMedia(existing.map((p) => p.media?.path).filter((p): p is string => !!p && !stillUsed.has(p)));
      uploaded.length = 0;
      onSaved();
    } catch (e: any) {
      // Don't leave behind files from a save that didn't finish
      await removePromptMedia(uploaded);
      setErr(e?.message ?? "Couldn't save prompts.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      {isCarers && (
        <p className="text-sm text-ink2">
          Only carers can read these. Please leave out the name of the person you care for.
        </p>
      )}
      {drafts.map((d, i) => {
        const hasText = d.answer.trim().length > 0;
        const v = hasText && needsCheck(d) ? validateMeaningful(d.answer, ruleFor(d.question)) : { ok: true as const };
        const nudge = isCarers && hasText ? carerAnswerNudge(d.answer) : null;
        return (
          <div key={d.key} className="border border-line rounded-lg p-3">
            <div className="flex items-baseline justify-between gap-2">
              <Field label={`Prompt ${i + 1}`}>
                <Select value={d.question} onChange={(e) => update(d.key, { question: e.target.value })}>
                  {groups.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.questions.map((q) => <option key={q} value={q}>{q}</option>)}
                    </optgroup>
                  ))}
                </Select>
              </Field>
              {drafts.length > 1 && (
                <button onClick={() => remove(d.key)} className="text-xs text-ink3 hover:text-crisis whitespace-nowrap mt-6">
                  Remove
                </button>
              )}
            </div>

            {d.media ? (
              <div>
                <PromptMediaView
                  kind={d.media.kind}
                  path={d.media.path}
                  src={d.media.previewUrl}
                  durationS={d.media.durationS}
                  label={d.answer.trim() || d.question}
                />
                <button onClick={() => setMedia(d.key, null)} className="mt-1.5 text-xs text-ink3 hover:text-crisis">
                  Remove {d.media.kind === "audio" ? "voice note" : d.media.kind === "image" ? "picture" : "video"}
                </button>
              </div>
            ) : d.adding === "audio" ? (
              <VoiceRecorder
                onDone={(blob, secs) => takeFile(d.key, blob, secs)}
                onCancel={() => update(d.key, { adding: null })}
              />
            ) : (
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Answer with a voice note, picture or video">
                <Button size="sm" variant="outline" onClick={() => update(d.key, { adding: "audio" })}>
                  <Icon name="mic" size={14} /> Voice note
                </Button>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-md border border-line hover:bg-ink/5 cursor-pointer">
                  <Icon name="camera" size={14} /> Picture
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" className="sr-only"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) takeFile(d.key, f); }} />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-md border border-line hover:bg-ink/5 cursor-pointer">
                  <Icon name="play" size={14} /> Video
                  <input type="file" accept="video/mp4,video/quicktime,video/webm" className="sr-only"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) takeFile(d.key, f); }} />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-md text-ink3 hover:bg-ink/5 cursor-pointer">
                  Audio file
                  <input type="file" accept="audio/*" className="sr-only"
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) takeFile(d.key, f); }} />
                </label>
              </div>
            )}
            {mediaErr[d.key] && <p className="mt-1.5 text-sm text-crisis">{mediaErr[d.key]}</p>}

            <Field label={d.media ? "Caption (optional)" : "Your answer"} error={v.ok ? undefined : v.reason}>
              <Textarea
                rows={2}
                value={d.answer}
                onChange={(e) => update(d.key, { answer: e.target.value })}
                maxLength={500}
                placeholder={d.media ? "A few words about it, also read out by screen readers." : "Take your time. Or answer with a voice note, picture or video."}
              />
            </Field>
            {nudge && (
              <p className="mt-1.5 text-xs text-ochre flex items-start gap-1.5">
                <Icon name="shield" size={14} className="mt-px shrink-0" /> {nudge}
              </p>
            )}
          </div>
        );
      })}

      <p className="text-xs text-ink3">
        {isCarers
          ? "Light prompts can be read by any carer, deeper prompts only by your carers Tribe, and heavy prompts stay private to you."
          : "Light prompts can be read by any member, deeper prompts only by your Tribe, and heavy prompts stay private to you."}
        {" "}Voice notes, pictures and videos follow the same rule. Voice notes can be up to 5 minutes and videos up to 2 minutes.
      </p>
      <button onClick={add} className="text-sm text-terracotta hover:underline">+ Add another prompt</button>

      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button size="sm" onClick={save} disabled={busy || drafts.some((d) => d.adding === "audio")}>
          {busy ? "Saving…" : "Save prompts"}
        </Button>
        {progress && <span className="text-sm text-ink3" aria-live="polite">{progress}</span>}
      </div>
    </div>
  );
}

/** The carer's own caring details (carers network only). */
function CarerDetailsEditor({ userId, presence, onSaved }: {
  userId: string;
  presence: CarerPresence;
  onSaved: () => void;
}) {
  const save = useSaveCarerPresence(userId);
  const [draft, setDraft] = React.useState<CarerPresence>(presence);
  const [err, setErr] = React.useState<string | null>(null);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);

  function toggleTag(id: string) {
    setDraft((d) => ({ ...d, tags: d.tags.includes(id) ? d.tags.filter((t) => t !== id) : [...d.tags, id] }));
  }

  async function onSave() {
    setErr(null);
    try {
      await save.mutateAsync(draft);
      setSavedAt(Date.now());
      onSaved();
    } catch (e: any) {
      setErr(e?.message ?? "Couldn't save.");
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink2">
        Only carers can see these. They're about you, not the person you care for.
      </p>
      <fieldset>
        <legend className="eyebrow mb-2">Right now</legend>
        <div className="flex flex-wrap gap-2">
          {CARING_STATUS_OPTIONS.map((o) => (
            <Chip key={o.id} as="button" active={draft.status === o.id} onClick={() => setDraft((d) => ({ ...d, status: o.id }))}>
              {o.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-2">Your relationship to them</legend>
        <div className="flex flex-wrap gap-2">
          {RELATIONSHIP_OPTIONS.map((o) => (
            <Chip key={o.id} as="button" active={draft.relationship === o.id} onClick={() => setDraft((d) => ({ ...d, relationship: o.id }))}>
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
              active={draft.duration === o.id}
              onClick={() => setDraft((d) => ({ ...d, duration: d.duration === o.id ? null : o.id }))}
            >
              {o.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-2">What you're dealing with as a carer</legend>
        <div className="flex flex-wrap gap-2">
          {CARER_TAGS.map((t) => (
            <Chip key={t.id} as="button" active={draft.tags.includes(t.id)} onClick={() => toggleTag(t.id)}>
              {t.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex items-center gap-3 pt-2">
        <Button size="sm" onClick={onSave} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        {savedAt && !save.isPending && <span className="text-xs text-forest">✓ Saved</span>}
      </div>
    </div>
  );
}

function ReactionsEditor({ userId, profile, onSaved }: { userId: string; profile: any; onSaved: () => void }) {
  const [wallLikes, setWallLikes] = React.useState(profile.allow_wall_likes !== false);
  const [wallComments, setWallComments] = React.useState(profile.allow_wall_comments !== false);
  const [mediaLikes, setMediaLikes] = React.useState(profile.allow_media_likes !== false);
  const [mediaComments, setMediaComments] = React.useState(profile.allow_media_comments !== false);
  const [promptLikes, setPromptLikes] = React.useState(profile.allow_prompt_likes !== false);
  const [promptComments, setPromptComments] = React.useState(profile.allow_prompt_comments !== false);

  const rows: { key: string; label: string; like: boolean; setLike: (v: boolean) => void; comment: boolean; setComment: (v: boolean) => void }[] = [
    { key: "wall",   label: "Wall posts",       like: wallLikes,   setLike: setWallLikes,   comment: wallComments,   setComment: setWallComments   },
    { key: "media",  label: "Photos & videos",  like: mediaLikes,  setLike: setMediaLikes,  comment: mediaComments,  setComment: setMediaComments  },
    { key: "prompt", label: "Prompts",          like: promptLikes, setLike: setPromptLikes, comment: promptComments, setComment: setPromptComments },
  ];

  return (
    <SaveForm
      userId={userId}
      patch={{
        allow_wall_likes:      wallLikes,
        allow_wall_comments:   wallComments,
        allow_media_likes:     mediaLikes,
        allow_media_comments:  mediaComments,
        allow_prompt_likes:    promptLikes,
        allow_prompt_comments: promptComments,
      }}
      onSaved={onSaved}
    >
      <p className="text-sm text-ink2">
        Choose which parts of your profile other members can react to. Turning a
        toggle off hides the heart or 💬 button on that surface for everyone else
        — your existing likes and comments stay visible to you.
      </p>

      <div className="overflow-hidden rounded-md border border-line">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 px-4 py-2 bg-bone text-xs uppercase tracking-wider text-ink3 font-mono">
          <span>Surface</span>
          <span>Likes</span>
          <span>Comments</span>
        </div>
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[1fr_auto_auto] gap-x-6 px-4 py-3 border-t border-line items-center text-sm">
            <span className="text-ink2">{r.label}</span>
            <label className="inline-flex items-center gap-2 justify-self-center cursor-pointer">
              <input
                type="checkbox"
                checked={r.like}
                onChange={(e) => r.setLike(e.target.checked)}
                className="accent-terracotta"
                aria-label={`Allow likes on ${r.label}`}
              />
            </label>
            <label className="inline-flex items-center gap-2 justify-self-center cursor-pointer">
              <input
                type="checkbox"
                checked={r.comment}
                onChange={(e) => r.setComment(e.target.checked)}
                className="accent-terracotta"
                aria-label={`Allow comments on ${r.label}`}
              />
            </label>
          </div>
        ))}
      </div>
    </SaveForm>
  );
}

// ── Reusable save form ───────────────────────────────────────────────────────

function SaveForm({
  userId,
  patch,
  onSaved,
  disabled,
  beforeSave,
  saveWith,
  children,
}: {
  userId: string;
  patch: Record<string, any>;
  onSaved: () => void;
  disabled?: boolean;
  beforeSave?: () => Promise<void>;
  /** Saves somewhere other than `profiles` (e.g. the presence tables). Replaces the patch update. */
  saveWith?: (supa: NonNullable<ReturnType<typeof getSupabaseBrowser>>) => Promise<void>;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      if (beforeSave) await beforeSave();
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      if (saveWith) {
        await saveWith(supa);
      } else {
        const { error } = await supa.from("profiles").update(patch).eq("id", userId);
        if (error) throw error;
      }
      setSavedAt(Date.now());
      onSaved();
    } catch (e: any) {
      setErr(e?.message ?? "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {children}
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex items-center gap-3 pt-2">
        <Button size="sm" onClick={save} disabled={busy || disabled}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {savedAt && !busy && <span className="text-xs text-forest">✓ Saved</span>}
      </div>
    </div>
  );
}
