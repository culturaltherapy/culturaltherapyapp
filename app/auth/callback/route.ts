import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";

// Handles OAuth redirects (Google, Apple) and magic-link sign-ins.
// Supabase redirects here with ?code=... after the provider flow.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Only ever a page on this site (otherwise "?next=@evil.com" would redirect away)
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await getSupabaseServer();
    if (supabase) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);

      // A sign-in code works once. Phones sometimes open this link twice
      // (back button, tab restore, link preview); the second try fails even
      // though the first one signed them in. If they're signed in, carry on
      // rather than sending them back to sign in again.
      let userId = data?.session?.user?.id ?? null;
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
          await supabase.functions.invoke("send-account-emails", { body: {} }).catch(() => undefined);
        }
        const destination = onboardingDone ? next : "/onboarding";
        return NextResponse.redirect(`${origin}${destination}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/signin?error=auth_failed`);
}
