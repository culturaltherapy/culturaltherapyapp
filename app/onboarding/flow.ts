// Onboarding step registry. Which steps a person sees depends on who they're
// joining as: someone with lived experience, a carer, or both.

export type JoiningAs = "le" | "carer" | "both";

export type StepId =
  | "account" | "welcome" | "joiningAs"
  | "identity" | "carerAge" | "roots" | "location"
  | "experience" | "diagnosis" | "prompts"
  | "carerContext" | "carerTags" | "carerPrompts" | "presence"
  | "avatar" | "id" | "coc";

const LE_STEPS: StepId[] = [
  "account", "welcome", "joiningAs",
  "identity", "roots", "location", "experience", "diagnosis", "prompts",
  "avatar", "id", "coc",
];

const CARER_STEPS: StepId[] = [
  "account", "welcome", "joiningAs",
  "identity", "carerAge", "roots", "location",
  "carerContext", "carerTags", "carerPrompts",
  "avatar", "id", "coc",
];

const BOTH_STEPS: StepId[] = [
  "account", "welcome", "joiningAs",
  "identity", "carerAge", "roots", "location", "experience", "diagnosis", "prompts",
  "carerContext", "carerTags", "carerPrompts", "presence",
  "avatar", "id", "coc",
];

/** Steps for a path. When the carers network is switched off, everyone takes the lived-experience path without the "joining as" choice. */
export function stepsFor(joiningAs: JoiningAs, carersEnabled: boolean): StepId[] {
  if (!carersEnabled) return LE_STEPS.filter((id) => id !== "joiningAs");
  if (joiningAs === "carer") return CARER_STEPS;
  if (joiningAs === "both") return BOTH_STEPS;
  return LE_STEPS;
}

export const includesLivedExperience = (j: JoiningAs) => j === "le" || j === "both";
export const includesCarers = (j: JoiningAs) => j === "carer" || j === "both";

/**
 * The step order before paths existed (onboarding v1), used to resume a
 * half-finished onboarding saved under the old numeric step key.
 */
export const LEGACY_STEP_IDS: StepId[] = [
  "account", "welcome", "identity", "roots", "location",
  "experience", "diagnosis", "prompts", "avatar", "id", "coc",
];
