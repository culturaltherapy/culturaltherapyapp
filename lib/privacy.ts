// Privacy policy text shown on /privacy.
//
// Team-written and signed off. Never reword it in code: change the wording
// in the team's Word document first, then copy it here verbatim.
//   - Video meetings section: drafts/Privacy-Policy-Video-Meetings-Final.docx
//     (approved 04/12/2026, chat and retention update 05/12/2026)
//     "Calls with moderators" added: team wording sent in chat 10/12/2026.
//   - Main sections: drafts/Privacy-Policy-Main-Draft-Updated-09-12.docx, the
//     team's "Rewrite" lines (approved by Michael Kojo Appau-Bonsu, Co-founder;
//     data protection / safeguarding review by Gerald Appau-Bonsu; 09/12/2026).
//     Agreed edits: section 4 "show show" corrected to "show" (team agreed
//     09/12/2026). Drafting notes left out, as members can't see the draft's
//     Part A: section 2's last sentence ("Part A lists it in full; ...") and
//     "(list from Part A)" in section 7.
//     Section 9 (how long we keep it): team wording sent in chat 09/12/2026,
//     same sign-off; agreed corrections "app works" -> "app to work" and
//     "its overwritten" -> "it's overwritten"; inactive accounts: the team
//     chose "Currently, we don't delete inactive accounts."

export type PolicySection = { heading: string; body: string[] };

export const PRIVACY_VIDEO_MEETINGS: { title: string; sections: PolicySection[] } = {
  title: "Video meetings in co-production spaces",
  sections: [
    {
      heading: "",
      body: [
        "Co-production spaces can hold live video meetings, including breakout rooms. We use Zoom Video Communications, Inc. (\"Zoom\") to carry the audio and video. Zoom only acts as our data processor: it handles this data only on our instructions and under a data processing agreement with us. You never need a Zoom account, and you won't see Zoom's apps or branding.",
      ],
    },
    {
      heading: "What Zoom receives",
      body: [
        "Whenever you join a meeting, Zoom only receives: your audio and video (if your microphone or camera is on); anything you share on screen; your Cultural Therapy username; an internal account number that Zoom can't link to your name or email; and technical details such as your IP address, device and browser, which it needs to connect the call.",
      ],
    },
    {
      heading: "What Zoom doesn't receive",
      body: [
        "Zoom doesn't receive your real name, email address, profile, the meeting chat, the meeting's shared notes, or any documents in the space. These stay safe with Cultural Therapy.",
      ],
    },
    {
      heading: "Calls with moderators",
      body: [
        "Moderators will need to talk to a member by voice or video on occasions, for example after a report or to check someone is safe. These calls use the same Zoom service as co-production meetings and work the same way: they happen on our own screen, they are never recorded, and Zoom receives the same limited details described in this section. Only the moderator and the member are on the call.",
      ],
    },
    {
      heading: "No recording or transcription",
      body: [
        "We don't record meetings, and we don't use automatic transcription or AI summaries. Recording is switched off in our meeting settings. Our code of conduct asks members not to record, screenshot or photograph meetings themselves.",
      ],
    },
    {
      heading: "What we keep",
      body: [
        "We take note of when you join and leave a meeting, and we keep the meeting chat. We use this to keep meetings safe, to support moderation, and to measure how much video we use. We keep these for 12 months, then delete them automatically.",
      ],
    },
    {
      heading: "Where your data is processed",
      body: [
        "Zoom is based in the United States and may process meeting data outside the UK. Where it does, the transfer is protected by the safeguards in our data processing agreement with Zoom, which include the UK International Data Transfer Addendum to the EU Standard Contractual Clauses.",
      ],
    },
    {
      heading: "How long Zoom keeps it",
      body: [
        "Audio, video and screen sharing pass through Zoom live and aren't stored. Zoom keeps limited technical records about meetings, such as connection quality, for up to 15 months.",
      ],
    },
    {
      heading: "Your choices",
      body: [
        "Your browser asks your permission before any meeting uses your camera or microphone. Your camera starts on and your microphone starts off. You can turn either off at any time, before or during a meeting, and you can leave whenever you want.",
      ],
    },
    {
      heading: "Moderators",
      body: [
        "Moderators may join any meeting or breakout room, sometimes quietly, to keep everyone safe. Every meeting shows a notice that a moderator may be present.",
      ],
    },
    {
      heading: "If we change video provider",
      body: [
        "If we move meetings to a different provider, we'll update this policy and tell members before the change.",
      ],
    },
  ],
};

/** Main sections, in order. The video meetings section goes before the last one. */
export const PRIVACY_LAST_UPDATED = "10 December 2026";

export const PRIVACY_MAIN: PolicySection[] = [
  {
    heading: "Who we are",
    body: [
      "Cultural Therapy (B.L.E.S.S.) runs this app. We are the data controller for the personal information given. You can contact us about privacy at culturaltherapy.co.uk@gmail.com.",
    ],
  },
  {
    heading: "What we collect",
    body: [
      "We collect what you give us when you join and use the app: things such as your account details, your profile, what you share about your lived experience or caring, and what you post and send.",
    ],
  },
  {
    heading: "Sensitive information about health",
    body: [
      "Some of what you share is about mental health, either your own or someone you care for. This is treated by the law as special category data and it is only used with your explicit consent, which you give when you choose to add it. You can change or remove it at any time in your profile.",
    ],
  },
  {
    heading: "How we use your information",
    body: [
      "We need your information in order to run your account and the two networks; to show your profile to the people you choose; to deliver your messages and posts; to run co-production spaces and meetings; to send the emails you ask for; and to keep members safe through moderation and safeguarding. We do not sell your information, we never show adverts, and we do not use AI to write or summarise anything you share.",
    ],
  },
  {
    heading: "Who can see what",
    body: [
      "You are in control of who sees each part of your profile: everyone in your network, your Tribe, your Village, or only you. The Lived Experience and Carers networks are kept separate: carers never see your lived experience tags or diagnosis, and the lived experience network never sees your caring details, unless you belong to both and choose to link them. Photos and videos now have their own setting for each item (Public, My Tribes or Just me), similar to wall post choices. All of these can be chosen to appear on the community wall, if they are already set to public.",
    ],
  },
  {
    heading: "Safety, moderation and safeguarding",
    body: [
      "For safety reasons, trained moderators review reports and may see reported content and the conversation around it. Moderators may join co-production meetings quietly to ensure safety. If we believe someone is at serious risk of harm, we may be obliged to share information with emergency services.",
    ],
  },
  {
    heading: "Services that help us run the app",
    body: [
      "We use trusted providers to host and run the app. They only use your information under our instructions, through data processing agreements.",
    ],
  },
  {
    heading: "Where your information is stored",
    body: [
      "Some of our providers are based outside the UK. Your information is protected by the UK's approved safeguards.",
    ],
  },
  {
    heading: "How long we keep it",
    body: [
      "As long as you have an account, we keep your information, in order for the app to work for you.",
      "If you delete your account, ask us in Settings. We will delete your profile, messages, posts, photos and videos, and other content linked to your account within a month of your request. We will let you know when it's done.",
      "What we keep after that, and why: We keep a record of reports or safeguarding concerns for 2 years after your account is deleted. This is to ensure safety and be prepared to respond to any follow-up communication. Only moderators and our safeguarding lead can see these records.",
      "Backups: Our database copies are kept for up to 7 days for recovery if something goes wrong, then it's overwritten.",
      "Meetings: We automatically delete meeting chats and attendance after 12 months (see Video meetings in co-production spaces).",
      "Inactive accounts: Currently, we don’t delete inactive accounts.",
    ],
  },
  {
    heading: "Your rights",
    body: [
      "You can ask for a copy of your information, ask us to correct or delete it, object to how we use it, or withdraw consent at any time. Ask us at culturaltherapy.co.uk@gmail.com. Potential complaints can be made to the Information Commissioner's Office (ico.org.uk).",
    ],
  },
  {
    heading: "Age",
    body: [
      "Cultural Therapy is only for adults aged 18 plus. This is for both networks (lived experience and carer).",
    ],
  },
  {
    heading: "Cookies and your device",
    body: [
      "We don't use advertising or tracking cookies. We only use necessary cookies to keep you signed in. We store small things in your browser, like an unfinished onboarding form, so you don't lose your place.",
    ],
  },
];

/** Shown after the video meetings section. */
export const PRIVACY_CHANGES: PolicySection = {
  heading: "Changes to this policy",
  body: ["We'll tell members in the app if we make important changes, before they take effect."],
};
