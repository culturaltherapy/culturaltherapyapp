// Carers network content.
//
// Option ids are stored in the database and must match the CHECK
// constraints in supabase/migrations/031_networks_core.sql (presence_carers).
// Labels are whole sentences so they can be translated later.
//
// The carer prompts and code-of-conduct clauses below are team-approved
// wording (product rule: no AI-generated profile prompts or course material).
// Changes to them need team and safeguarding sign-off.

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

// Team-approved carer prompts (signed off 29/11/2026 by the co-founder and the
// safeguarding lead; source: drafts/Carer-Prompts-Draft update.docx). Answers
// are stored against the question text, so don't edit wording without the team.
// Light = carers network, medium = Tribe only, heavy = private by default.
export const carerPromptLibrary = {
  light: [
    "The moment I realised I'd become a carer, not just a relative, partner or friend…",
    "On an ordinary weekday in our home caring looks like…",
    "A cultural tradition that helps me hold it all together is…",
    "What I wish my spiritual fellowship or community understood about caring…",
    "As a carer at my family gatherings the question I'm most tired of being asked is…",
    "How I explain my caring role to family overseas…",
    "One of the greatest skills caring has taught me to need that I never expected is…",
    "Positive moments we still share, even on the hard days…",
    "What “looking after family” meant where I grew up, and what it means to me now…",
    "The kind of understanding and empathy I'm looking for from carers in my Tribe…",
  ],
  medium: [
    "The first time I had to fight to be heard on behalf of the person I cared for in a ward round or assessment…",
    "A time I had to explain our culture for a professional to understand us properly…",
    "When I sensed a professional had already decided who we were before they'd met us…",
    "How I respond when the person I care for is labelled as “aggressive”, “non-compliant” or “difficult”…",
    "When the system offers us care that clashes with our culture or spirituality, I…",
    "How my family's beliefs about what's really going on (spiritual, medical or both) shape the way I care…",
    "“What will people say?” How I protect the dignity of the person I care for when the community starts talking…",
    "Being the mediator for my family, the services and the person I care for feels like…",
    "How I hold my ground when relatives here or overseas think I'm doing it wrong…",
  ],
  heavy: [
    "A time I believe the person I cared for was treated differently because of their race, and what I did about it…",
    "How I feel when I hear the police or a crisis team are on their way…",
    "A decision I made for the person I care for that I still regret…",
    "A time when caring meant putting my own health, work or relationships on hold…",
    "What it's like to feel invisible and unappreciated as a carer, either by my family or the system…",
    "What being “the strong one” has really cost me…",
    "The anger or guilt I don't say out loud…",
    "The moment I realised I needed someone to care for me too…",
  ],
};

export const LE_COC_VERSION = "le-2026-11";
export const CARER_COC_VERSION = "carers-2026-12";

// Carer version of general clause 1 ("Lived experience comes first"), shown
// in its place to people joining ONLY the carers network. Signed off
// 02/12/2026 by the co-founder and the safeguarding lead. Members joining
// both networks keep the original clause 1.
export const carerFirstClause = {
  id: "carer_coc0",
  title: "Focusing on your experience as a carer",
  body: "The carers network is built on the belief that people who have cared for someone have valuable knowledge to share. Lead with your own experience of caring, not a position of authority over anyone else's. Please don't diagnose the person you care for, other members, or the people they care for. Speak from where you've stood, not on behalf of the person you care for.",
};

// Team-approved carers code of conduct (signed off 30/11/2026 by the co-founder
// and the safeguarding lead). Shown after the general code of conduct for
// anyone joining the carers network. Clause ids are stored in coc_acceptances,
// so keep them stable; bump CARER_COC_VERSION whenever the wording changes.
export const carerCodeOfConduct: { id: string; title: string; body: string }[] = [
  {
    id: "carer_coc1",
    title: "Protect the person you care for",
    body: "Don't share their name, photo, or anything that could identify them. Their story is theirs.",
  },
  {
    id: "carer_coc2",
    title: "Share what you need, not their whole story",
    body: "Talk about their health only as much as you need for support, but please keep it anonymous.",
  },
  {
    id: "carer_coc3",
    title: "Assume they could be reading",
    body: "The person you care for may use Cultural Therapy too. Only write what they'd be comfortable reading.",
  },
  {
    id: "carer_coc4",
    title: "No screenshots or private messages",
    body: "Don't post their messages, letters or screenshots, even with names removed.",
  },
  {
    id: "carer_coc5",
    title: "Peers, not professionals",
    body: "Members and Carer Supporters share experiences only. Please don't give medical or legal advice.",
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
