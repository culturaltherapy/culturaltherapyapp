// Privacy policy text shown on /privacy.
//
// Team-written and signed off. Never reword it in code: change the wording
// in the team's Word document first, then copy it here verbatim.
//   - Video meetings section: drafts/Privacy-Policy-Video-Meetings-Final.docx
//     (approved 04/12/2026, chat and retention update 05/12/2026)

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
