import { NextResponse, after } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";

// Handles OAuth redirects (Google, Apple) and magic-link sign-ins.
// Supabase redirects here with ?code=... after the provider flow.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Only ever a page on this site (otherwise "?next=@evil.com" would redirect away)
  const next = safeNext(searchParams.get("next"));
  // Why it didn't work, so the sign-in page can say something useful and the
  // reason shows in the Vercel logs (no personal details are logged)
  let reason = "link";

  // Google or Supabase sent back an error instead of a code (e.g. cancelled)
  const providerError = searchParams.get("error");
  if (!code && providerError) {
    console.error("[auth/callback] provider error:", providerError, searchParams.get("error_code") ?? "", searchParams.get("error_description") ?? "");
    reason = providerError === "access_denied" ? "cancelled" : "provider";
  }

  if (code) {
    const supabase = await getSupabaseServer();
    if (supabase) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);

      // A sign-in code works once. Phones sometimes open this link twice
      // (back button, tab restore, link preview); the second try fails even
      // though the first one signed them in. If they're signed in, carry on
      // rather than sending them back to sign in again.
      let userId = data?.session?.user?.id ?? null;
      if (error) {
        console.error("[auth/callback] code exchange failed:", (error as any).name ?? "", (error as any).code ?? "", error.message);
        // The sign-in started in a different browser or app from the one
        // Google came back to, so this browser doesn't hold its secret half
        if ((error as any).name === "AuthPKCECodeVerifierMissingError" || /code verifier/i.test(error.message)) reason = "other_browser";
      }
      if (error || !userId) {
        const { data: u } = await supabase.auth.getUser();
        userId = u?.user?.id ?? null;
      }

      if (userId) {
        // Check if user has completed onboarding (explicit timestamp).
        // If not, send them to /onboarding regardless of what `next` says.
        const { data: profile } = await (supabase as any)
          .from("profiles")
          .select("onboarding_completed_at")
          .eq("id", userId)
          .maybeSingle();

        const onboardingDone = profile?.onboarding_completed_at != null;
        if (!onboardingDone) {
          // Fresh (or still-onboarding) account — drain the queue in case
          // the auth.users trigger just queued a welcome_signup email for
          // this OAuth sign-up, so it doesn't wait on some other action.
          // This runs AFTER the member is sent on: it sends queued emails one
          // by one and used to keep new members on a blank page long enough
          // that they went back and signed in again.
          const fnUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-account-emails`;
          const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
          const token = data?.session?.access_token ?? anon;
          after(async () => {
            try {
              await fetch(fnUrl, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
                body: "{}",
                signal: AbortSignal.timeout(20_000),
              });
            } catch { /* the nightly/other triggers still send it */ }
          });
        }
        const destination = onboardingDone ? next : "/onboarding";
        return NextResponse.redirect(`${origin}${destination}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/signin?error=auth_failed&reason=${reason}`);
}
