import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";

// Email links that work in any browser (the reset email may be opened on a
// phone, not where it was asked for). The Supabase email template links here
// with ?token_hash={{ .TokenHash }}&type=recovery, and we swap the token for
// a session. /auth/callback is still used for Google sign-in.
const TYPES: EmailOtpType[] = ["recovery", "magiclink", "email"];

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await getSupabaseServer();
    if (supabase) {
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error) {
        const destination = type === "recovery" ? "/settings?reset=1" : safeNext(searchParams.get("next"));
        return NextResponse.redirect(`${origin}${destination}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/signin?error=auth_failed`);
}
