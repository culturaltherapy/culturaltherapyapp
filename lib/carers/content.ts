// Carers network content.
//
// Option ids are stored in the database and must match the CHECK
// constraints in supabase/migrations/031_networks_core.sql (presence_carers).
// Labels are whole sentences so they can be translated later.
//
// ⚠ DRAFT WORDING. The carer prompts and code-of-conduct clauses below were
// drafted as placeholders and must be rewritten by the Cultural Therapy team
// before launch (product rule: no AI-generated profile prompts or course
// material). The carers network stays off (app_config.carers_network_enabled)
// until they are.

export type Option<T extends string = string> = { id: T; label: string };

export type CaringStatus = "current" | "former" | "bereaved";
export type Relationship =
  | "parent" | "partner" | "adult_child" | "sibling" | "grandparent"
  | "other_family" | "friend" | "community";
export type CaringDuration = "under_1" | "1_5" | "5_10" | "over_10";

export const CARING_STATUS_OPTIONS: Option<CaringStatus>[] = [
  { id: "current",  label: "I'm caring for someone now" },
  { id: "former",   label: "I used to care for someone" },
  { id: "bereaved", label: "The person I cared for has died" },
];

export const RELATIONSHIP_OPTIONS: Option<Relationship>[] = [
  { id: "parent",       label: "I'm their parent" },
  { id: "partner",      label: "I'm their partner or spouse" },
  { id: "adult_child",  label: "I'm their son or daughter" },
  { id: "sibling",      label: "I'm their brother or sister" },
  { id: "grandparent",  label: "I'm their grandparent" },
  { id: "other_family", label: "I'm other family (aunt, uncle, cousin…)" },
  { id: "friend",       label: "I'm their friend" },
  { id: "community",    label: "I'm from their church or community" },
];

export const CARING_DURATION_OPTIONS: Option<CaringDuration>[] = [
  { id: "under_1", label: "Less than a year" },
  { id: "1_5",     label: "1 to 5 years" },
  { id: "5_10",    label: "5 to 10 years" },
  { id: "over_10", label: "More than 10 years" },
];

/** About the carer's own experience — never the cared-for person's condition. */
export const CARER_TAGS: Option[] = [
  { id: "navigating_services",          label: "Navigating services" },
  { id: "hospital_and_sectioning",      label: "Hospital stays and sectioning" },
  { id: "crisis_moments",               label: "Crisis moments" },
  { id: "medication_and_appointments",  label: "Medication and appointments" },
  { id: "burnout",                      label: "Burnout" },
  { id: "guilt_and_resentment",         label: "Guilt and resentment" },
  { id: "stigma_family_church",         label: "Stigma in family or church" },
  { id: "faith_and_caring",             label: "Faith and caring" },
  { id: "juggling_work",                label: "Juggling work and caring" },
  { id: "money_and_benefits",           label: "Money and benefits" },
  { id: "being_heard_by_professionals", label: "Being heard by professionals" },
  { id: "caring_from_abroad",           label: "Caring from abroad" },
  { id: "caring_alone",                 label: "Caring alone" },
  { id: "siblings_and_children",        label: "Supporting siblings and children" },
  { id: "grief_and_loss",               label: "Grief and loss" },
  { id: "life_after_caring",            label: "Life after caring" },
];

export function labelFor(options: Option[], id: string | null | undefined): string {
  return options.find((o) => o.id === id)?.label ?? "";
}

// ⚠ DRAFT — replace with team-written prompts before launch.
export const carerPromptLibrary = {
  light: [
    "What keeps you going on the hard days?",
    "Something small that helps me rest.",
    "What I wish people knew about carers.",
  ],
  medium: [
    "What I've learned about getting services to listen.",
    "How caring has changed things at home.",
    "The support I wish I'd had at the start.",
  ],
  heavy: [
    "The hardest moment so far, and what got me through.",
    "Something I carry that I rarely say out loud.",
  ],
};

export const LE_COC_VERSION = "le-2026-11";
export const CARER_COC_VERSION = "carers-2026-11-draft";

// ⚠ DRAFT — replace with team-written clauses before launch. Shown after the
// general code of conduct for anyone joining the carers network.
export const carerCodeOfConduct: { id: string; title: string; body: string }[] = [
  {
    id: "carer_coc1",
    title: "Protect the person you care for",
    body: "Don't share their name, photo, or anything that could identify them. Their story is theirs.",
  },
  {
    id: "carer_coc2",
    title: "Share what you need, not their whole story",
    body: "Talk about their health only as much as you need to get support, and keep it anonymous.",
  },
  {
    id: "carer_coc3",
    title: "Assume they could be reading",
    body: "The person you care for may use Cultural Therapy too. Write as if they might see it.",
  },
  {
    id: "carer_coc4",
    title: "No screenshots or private messages",
    body: "Don't post their messages, letters or screenshots, even with names removed.",
  },
  {
    id: "carer_coc5",
    title: "Peers, not professionals",
    body: "Members and Carer Supporters share experience. They don't give medical or legal advice.",
  },
  {
    id: "carer_coc6",
    title: "If they're in danger, act now",
    body: "If the person you care for is at risk, use the crisis lines at the top of the page or call emergency services.",
  },
];

// Gentle nudges for carer prompt answers — they never block saving.
const DIAGNOSIS_WORDS = [
  "schizophrenia", "schizophrenic", "bipolar", "psychosis", "psychotic",
  "personality disorder", "bpd", "eupd", "ptsd", "ocd", "depression",
  "anorexia", "bulimia", "dementia", "autism", "adhd", "sectioned under",
];
const RELATION_WORDS = "son|daughter|husband|wife|partner|brother|sister|mum|mom|dad|father|mother|nephew|niece|cousin|grandson|granddaughter|friend";

/** Returns a gentle privacy reminder for a carer's answer, or null. */
export function carerAnswerNudge(answer: string): string | null {
  const text = answer.toLowerCase();
  if (new RegExp(`\\b[Mm]y (${RELATION_WORDS}),? [A-Z][a-z]+`).test(answer)) {
    return "It looks like you've named the person you care for. Consider leaving their name out.";
  }
  if (DIAGNOSIS_WORDS.some((w) => text.includes(w))) {
    return "You've mentioned a diagnosis. Share it only if you need to; their health story is theirs.";
  }
  return null;
}
