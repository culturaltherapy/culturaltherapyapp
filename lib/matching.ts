// Lived experience match % (replaces the old random placeholder).
//
// Built only from what both members chose to share on their profiles:
//   - lived-experience tags   (the main signal)
//   - roots / descent
//   - where they live (same city, or same country)
// Diagnosis is never used: it is opt-in and kept separate (HANDOFF §13).
//
// The weights below are a starting point for the team to agree. Change them
// here only; everything else follows. Carers never get a match figure.

export const MATCH_WEIGHTS = {
  experiences: 60,
  roots: 25,
  place: 15,
} as const;

export type MatchInput = {
  experienceTags: string[];
  descent: string[];
  city: string;
  country: string;
};

export type MatchResult = {
  pct: number;
  sharedExperiences: number;
  sharedRoots: boolean;
  place: "city" | "country" | null;
};

const norm = (s: string) => s.trim().toLowerCase();

function setOf(list: string[] | null | undefined): Set<string> {
  return new Set((list ?? []).map(norm).filter(Boolean));
}

/** Share of the smaller list that the two have in common (0–1). */
function overlap(a: Set<string>, b: Set<string>): { shared: number; score: number } {
  if (!a.size || !b.size) return { shared: 0, score: 0 };
  let shared = 0;
  a.forEach((x) => { if (b.has(x)) shared++; });
  return { shared, score: shared / Math.min(a.size, b.size) };
}

/**
 * How closely another member's profile matches mine, or null when I haven't
 * shared anything to match on. A part I haven't filled in is left out of the
 * calculation rather than counted against the other person.
 */
export function matchProfiles(me: MatchInput, them: MatchInput): MatchResult | null {
  const myTags = setOf(me.experienceTags);
  const myRoots = setOf(me.descent);
  const myCity = norm(me.city ?? "");
  const myCountry = norm(me.country ?? "");

  let weight = 0;
  let total = 0;

  const exp = overlap(myTags, setOf(them.experienceTags));
  if (myTags.size) { weight += MATCH_WEIGHTS.experiences; total += MATCH_WEIGHTS.experiences * exp.score; }

  const roots = overlap(myRoots, setOf(them.descent));
  if (myRoots.size) { weight += MATCH_WEIGHTS.roots; total += MATCH_WEIGHTS.roots * roots.score; }

  let place: MatchResult["place"] = null;
  if (myCity || myCountry) {
    weight += MATCH_WEIGHTS.place;
    const theirCity = norm(them.city ?? "");
    const theirCountry = norm(them.country ?? "");
    const sameCountry = !!myCountry && myCountry === theirCountry;
    // The same city name in a different country isn't the same place
    if (myCity && myCity === theirCity && (sameCountry || !myCountry || !theirCountry)) place = "city";
    else if (sameCountry) place = "country";
    total += MATCH_WEIGHTS.place * (place === "city" ? 1 : place === "country" ? 0.5 : 0);
  }

  if (!weight) return null;
  return {
    pct: Math.round((100 * total) / weight),
    sharedExperiences: exp.shared,
    sharedRoots: roots.shared > 0,
    place,
  };
}

/** Plain-language reasons, e.g. "2 shared experiences · Shared roots · Same city". */
export function matchReasons(m: MatchResult | null | undefined): string {
  if (!m) return "";
  const parts: string[] = [];
  if (m.sharedExperiences) parts.push(`${m.sharedExperiences} shared experience${m.sharedExperiences === 1 ? "" : "s"}`);
  if (m.sharedRoots) parts.push("Shared roots");
  if (m.place === "city") parts.push("Same city");
  else if (m.place === "country") parts.push("Same country");
  return parts.join(" · ");
}
