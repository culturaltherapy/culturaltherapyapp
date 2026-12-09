// Wording shown when a member suggests a new discussion room.
//
// Signed off by the team on 2026-12-09 (Claude drafted it; the team
// approved it, adding "as soon as possible"). Don't reword it in code:
// changes go to the team first.

export const ROOM_SUGGESTION_INTRO = {
  heading: "Why new rooms are approved first",
  paragraphs: [
    "Every discussion room needs people looking after it, so a moderator checks each suggestion before the room opens.",
  ],
  reasons: [
    "Safety: a moderator can keep an eye on the room and step in if someone is struggling.",
    "Fewer, busier rooms: we check there isn't already a room for the same topic, so conversations aren't split.",
    "Fit: the topic needs to suit the community and our code of conduct.",
  ],
  next: [
    "A moderator will read your suggestion as soon as possible, usually within a few days.",
    "You'll get a notification when it's approved, or a short note if it isn't.",
    "They may tidy the name or description before the room opens.",
  ],
} as const;
