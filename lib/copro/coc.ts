// Co-production code of conduct, as written and signed off by the team on
// 2026-12-04 (co-founder and safeguarding lead). Do not reword here: changes
// go back to the team. When the wording changes, bump the version here AND in
// copro_coc_version() (migration 042) so everyone is asked to agree again.

import type { NetworkKind } from "@/lib/networks";

export type CoproClause = { id: string; title: string; body: string };

export const COPRO_COC_VERSION: Partial<Record<NetworkKind, string>> = {
  lived_experience: "le-2026-12-04",
};

export const COPRO_COC: Partial<Record<NetworkKind, CoproClause[]>> = {
  lived_experience: [
    {
      id: "copro_coc1",
      title: "What's shared here stays here",
      body: "Documents, notes and discussions in a space belong to that space. Please don't copy, forward or share them outside it unless the space agrees.",
    },
    {
      id: "copro_coc2",
      title: "No recording or screenshots",
      body: "Please don't record, screenshot or photograph a meeting or anyone on camera, including on another device.",
    },
    {
      id: "copro_coc3",
      title: "No AI note-takers",
      body: "Everything here is written by people. Please don't use AI tools to transcribe, summarise or rewrite what's said or shared in a space.",
    },
    {
      id: "copro_coc4",
      title: "Your camera, your choice",
      body: "Cameras start on and microphones start off. You can turn off your camera at any time, and you don't have to explain why.",
    },
    {
      id: "copro_coc5",
      title: "Only share your own story",
      body: "Ask before referring to another person's story in a meeting, breakout room or note. Consent is important.",
    },
    {
      id: "copro_coc6",
      title: "Credit each other",
      body: "Always reference and give credit when shared work uses someone's idea, experience or document. Share the source.",
    },
    {
      id: "copro_coc7",
      title: "Lived experience leads",
      body: "Disagree with ideas, not people. Every member's experience counts, and decisions are made openly in the Decisions tab.",
    },
    {
      id: "copro_coc8",
      title: "Breakout rooms follow the same rules",
      body: "Everything in this code of conduct applies to breakout rooms. Use 'Ask for help' to bring the facilitator in.",
    },
    {
      id: "copro_coc9",
      title: "A moderator may be present",
      body: "Moderators may join any meeting or breakout room, sometimes quietly, to keep everyone safe.",
    },
    {
      id: "copro_coc10",
      title: "If someone is in crisis",
      body: "Use Crisis help, which is in every meeting and breakout room, and tell the facilitator. Don't try to handle it alone.",
    },
    {
      id: "copro_coc11",
      title: "Facilitators can step in",
      body: "Facilitators can mute or remove people, and moderators can hide anything that breaks this code.",
    },
  ],
};
