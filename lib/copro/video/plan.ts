// The video account's current plan, for the moderators' dashboard only.
// Checked in Zoom Platform Studio on 2026-12-05. Update this when the plan
// changes (e.g. moving to Pay as you go, or switching to LiveKit).

export const VIDEO_PLAN = {
  name: "Zoom Build Platform free trial",
  /** One-off allowance: 1 credit = £1 */
  credits: 20,
  /** Video SDK sessions, per participant-minute */
  gbpPerMinute: 0.0028,
  /** Usage counts from here (the account was set up on 3 Dec 2026) */
  startedOn: "2026-12-01",
  endsOn: "2027-12-03",
  usageUrl: "https://platform.zoom.us/#/usage",
  /** Above roughly this many participant-minutes a month, LiveKit's $50 plan is cheaper */
  livekitMonthlyMinutes: 14000,
} as const;

export const minutesToGbp = (minutes: number) => minutes * VIDEO_PLAN.gbpPerMinute;
