/**
 * Where to go after signing in. Only paths on this site are allowed
 * ("/coproduce/…"), never another website ("//evil.com", "https://…",
 * "@evil.com"), so a crafted sign-in link can't send someone elsewhere.
 */
export function safeNext(raw: string | null | undefined, fallback = "/home"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  // Backslashes and control characters can be read as "another site" by browsers
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (raw.startsWith("/signin") || raw.startsWith("/auth/")) return fallback;
  return raw;
}
