// Co-production codes of conduct, as written and signed off by the team
// (co-founder and safeguarding lead): lived experience on 2026-12-04,
// carers on 2026-12-05. Do not reword here: changes
// go back to the team. When the wording changes, bump the version here AND in
// copro_coc_version() (migrations 042 and 044) so everyone is asked to agree again.

import type { NetworkKind } from "@/lib/networks";

export type CoproClause = { id: string; title: string; body: string };

export const COPRO_COC_VERSION: Partial<Record<NetworkKind, string>> = {
  lived_experience: "le-2026-12-04",
  carers: "carers-2026-12-05",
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
  ],  carers: [
    {
      id: "carer_copro_coc1",
      title: "What's shared here stays here",
      body: "Please don't copy, forward or share documents, notes and discussions in a space unless the space agrees.",
    },
    {
      id: "carer_copro_coc2",
      title: "No recording or screenshots",
      body: "Please don't record, screenshot or photograph a meeting or anyone on camera, including on another device.",
    },
    {
      id: "carer_copro_coc3",
      title: "No AI note-takers",
      body: "Everything here is authentically written by people. Please don't use AI tools to transcribe, summarise or rewrite what's said or shared in a space.",
    },
    {
      id: "carer_copro_coc4",
      title: "Your camera, your choice",
      body: "Cameras start on and microphones start off. You can turn off your camera at any time, and you don't have to explain why.",
    },
    {
      id: "carer_copro_coc5",
      title: "Protect the person you care for",
      body: "Don't share the name, photo or anything that could identify the person you care for. Either in a meeting, on camera, or in a note or document. Their privacy is paramount.",
    },
    {
      id: "carer_copro_coc6",
      title: "Assume they could be listening or reading",
      body: "The person you care for may use Cultural Therapy too. Only say or write what they'd be comfortable hearing or reading.",
    },
    {
      id: "carer_copro_coc7",
      title: "Share your experience, not theirs",
      body: "Speak more about your experience of caring, instead of focusing on the person you care for. Ask before referring to another member's story in a meeting, breakout room or note.",
    },
    {
      id: "carer_copro_coc8",
      title: "Credit each other",
      body: "Always reference and give credit when shared work uses someone's idea, experience or document. Share the source.",
    },
    {
      id: "carer_copro_coc9",
      title: "Carers' experience leads",
      body: "Disagree with ideas, not the person. Disagreements shouldn't be personal. Every carer's experience counts, and decisions are made openly in the Decisions tab.",
    },
    {
      id: "carer_copro_coc10",
      title: "Peers, not professionals",
      body: "Please don't give medical or legal advice in a space, even if you work in that field. Share what has worked for you as a carer.",
    },
    {
      id: "carer_copro_coc11",
      title: "Breakout rooms follow the same rules",
      body: "Everything in this code of conduct applies to breakout rooms. Use 'Ask for help' to bring the facilitator in.",
    },
    {
      id: "carer_copro_coc12",
      title: "A moderator may be present",
      body: "Moderators may join any meeting or breakout room, sometimes quietly, to keep everyone safe.",
    },
    {
      id: "carer_copro_coc13",
      title: "If someone is in crisis",
      body: "If you, another member or the person you care for is at risk, use Crisis help, which is in every meeting and breakout room, and tell the facilitator. Don't try to handle it alone.",
    },
    {
      id: "carer_copro_coc14",
      title: "Facilitators can step in",
      body: "Facilitators can mute or remove people, and moderators can hide anything that breaks this code.",
    },
  ],
};
