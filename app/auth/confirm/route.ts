import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";

// Email links that work in any browser (an email may be opened on a phone,
// not where it was asked for). The Supabase email templates link here with
// ?token_hash={{ .TokenHash }}&type=…, and we swap the token for a session:
//   Reset Password  type=recovery                       → Settings, new password
//   Magic Link      type=email&redirect_to={{ .RedirectTo }} → where they were going
//   Confirm signup  type=email                          → onboarding
//     (a new account: onboarding asks for the account before any answers,
//      so nothing is lost if the email is opened on another device)
// /auth/callback is still used for Google sign-in.
const TYPES: EmailOtpType[] = ["recovery", "magiclink", "email"];

/** The page to go to: ?next=…, or the next=… inside the app's own redirect_to. */
function nextFrom(searchParams: URLSearchParams, origin: string): string {
  const direct = searchParams.get("next");
  if (direct) return safeNext(direct);
  const redirectTo = searchParams.get("redirect_to");
  if (redirectTo) {
    try {
      const u = new URL(redirectTo);
      if (u.origin === origin) return safeNext(u.searchParams.get("next"));
    } catch { /* not a URL: ignore */ }
  }
  return safeNext(null);
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await getSupabaseServer();
    if (supabase) {
      const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error && data?.session) {
        if (type === "recovery") return NextResponse.redirect(`${origin}/settings?reset=1`);

        // Same rule as /auth/callback: finish onboarding first
        const { data: profile } = await (supabase as any)
          .from("profiles")
          .select("onboarding_completed_at")
          .eq("id", data.session.user.id)
          .maybeSingle();
        if (profile?.onboarding_completed_at == null) {
          // A new account may have a welcome email waiting; send it now
          await supabase.functions.invoke("send-account-emails", { body: {} }).catch(() => undefined);
          return NextResponse.redirect(`${origin}/onboarding`);
        }
        return NextResponse.redirect(`${origin}${nextFrom(searchParams, origin)}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/signin?error=auth_failed`);
}
