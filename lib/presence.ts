// Lived-experience presence lives in its own tables (migration 029) so that
// diagnosis visibility is enforced by the database, not just the UI.
// These helpers let profile loaders keep returning the familiar shape
// (profile.experience_tags / diagnosis / diagnosis_visibility).

import type { SupabaseClient } from "@supabase/supabase-js";

/** PostgREST embed to append to a `profiles` select. */
export const PRESENCE_EMBED =
  "presence_lived_experience(experience_tags), lived_experience_diagnosis(diagnosis, diagnosis_visibility)";

/** One-to-one embeds can arrive as an object or a one-item array. */
function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

/** Copies embedded presence fields back onto the profile row. */
export function flattenPresence<T extends Record<string, any>>(row: T | null): T | null {
  if (!row) return row;
  const presence = one(row.presence_lived_experience);
  const dx = one(row.lived_experience_diagnosis);
  const { presence_lived_experience: _p, lived_experience_diagnosis: _d, ...rest } = row;
  return {
    ...rest,
    experience_tags: presence?.experience_tags ?? [],
    diagnosis: dx?.diagnosis ?? null,
    diagnosis_visibility: dx?.diagnosis_visibility ?? "private",
  } as unknown as T;
}

/** Saves the signed-in user's lived-experience presence. Omitted fields are left as they are. */
export async function saveLivedExperiencePresence(
  supa: SupabaseClient<any, any, any>,
  userId: string,
  fields: {
    experienceTags?: string[];
    diagnosis?: string | null;
    diagnosisVisibility?: "public" | "tribe" | "village" | "private";
  }
) {
  if (fields.experienceTags !== undefined) {
    const { error } = await (supa as any)
      .from("presence_lived_experience")
      .upsert({ user_id: userId, experience_tags: fields.experienceTags, updated_at: new Date().toISOString() },
              { onConflict: "user_id" });
    if (error) throw error;
  }
  if (fields.diagnosis !== undefined || fields.diagnosisVisibility !== undefined) {
    const row: Record<string, any> = { user_id: userId, updated_at: new Date().toISOString() };
    if (fields.diagnosis !== undefined) row.diagnosis = fields.diagnosis?.trim() || null;
    if (fields.diagnosisVisibility !== undefined) row.diagnosis_visibility = fields.diagnosisVisibility;
    const { error } = await (supa as any)
      .from("lived_experience_diagnosis")
      .upsert(row, { onConflict: "user_id" });
    if (error) throw error;
  }
}
