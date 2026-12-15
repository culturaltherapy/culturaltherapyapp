"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/Button";
import { Field, Input, PasswordInput } from "@/components/ui/Field";
import { Sankofa } from "@/components/motifs/Motifs";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { safeNext } from "@/lib/safeNext";

/** The page the person was trying to reach before being asked to sign in. */
function nextPath() {
  if (typeof window === "undefined") return "/home";
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}

type Mode = "signin" | "signup" | "magic" | "reset";

export default function SignInPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  // Google sign-in is on its way: a second tap would start a second sign-in
  // and make the first one fail when Google sends the person back.
  const [oauthBusy, setOauthBusy] = React.useState(false);
  // Coming back with the browser's Back button from Google: allow a new try
  React.useEffect(() => {
    const reset = (e: PageTransitionEvent) => { if (e.persisted) setOauthBusy(false); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // Back from /auth/callback with a link that didn't work
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("error") !== "auth_failed") return;
    const reason = q.get("reason");
    if (reason === "other_browser") {
      setErr("Google sign-in didn't finish. This happens when it starts in one app or browser and comes back in another (for example the home-screen app and Chrome). Tap Continue with Google again here and it will work.");
    } else if (reason === "cancelled") {
      setErr("Google sign-in was cancelled. You can try again whenever you're ready.");
    } else if (reason === "provider") {
      setErr("Google sign-in didn't work this time. Please try again, or use your email instead.");
    } else {
      setErr("That link didn't work. It may have expired or already been used. Please ask for a new one.");
    }
  }, []);

  // Show banner if user completed onboarding before confirming email
  const hasPendingProfile = typeof window !== "undefined" && !!localStorage.getItem("ct_pending_profile");

  const heading: Record<Mode, string> = {
    signin: "Welcome back.",
    signup: "Make a space here.",
    magic: "Email me a sign-in link.",
    reset: "Reset your password."
  };

  const sub: Record<Mode, string> = {
    signin: "Pick up where you left off.",
    signup: "We'll walk you through onboarding next.",
    magic: "We'll send a one-tap link to your inbox.",
    reset: "We'll email you a reset link."
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);

    const supa = getSupabaseBrowser();

    // Demo path when Supabase isn't configured yet — let users explore
    if (!supa) {
      setBusy(false);
      if (mode === "signup") {
        router.push("/onboarding");
      } else {
        router.push("/home");
      }
      return;
    }

    try {
      if (mode === "signin") {
        const { error } = await supa.auth.signInWithPassword({ email, password });
        if (error) throw error;
        // A full page load, not router.push: the app may have remembered the
        // "not signed in, go to /signin" answer for this page from a moment
        // ago, which made people sign in twice.
        window.location.assign(nextPath());
        return;
      } else if (mode === "signup") {
        const { data, error } = await supa.auth.signUp({ email, password });
        if (error) throw error;
        // The auth.users trigger already queued a welcome_signup email —
        // drain it now rather than waiting on some other action to do so.
        // No auth required: the function is deployed with --no-verify-jwt.
        supa.functions.invoke("send-account-emails", { body: {} }).catch(() => undefined);
        // If session is null, Supabase requires email confirmation first
        if (!data.session) {
          setMsg("Check your inbox and tap the link to confirm your email. It signs you in and takes you to onboarding.");
          setBusy(false);
          return;
        }
        router.push("/onboarding");
      } else if (mode === "magic") {
        const { error } = await supa.auth.signInWithOtp({
          email,
          // Through /auth/callback, which swaps the link's code for a session
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}` }
        });
        if (error) throw error;
        setMsg("Check your inbox — link sent.");
      } else if (mode === "reset") {
        const { error } = await supa.auth.resetPasswordForEmail(email, {
          // Signs them in through /auth/callback, then Settings asks for the new password
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/settings?reset=1")}`
        });
        if (error) throw error;
        setMsg("Reset link sent. Check your inbox.");
      }
    } catch (e: any) {
      setErr(e?.message ?? "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function oauth(provider: "google") {
    if (oauthBusy) return;
    const supa = getSupabaseBrowser();
    if (!supa) {
      // Demo path
      router.push("/home");
      return;
    }
    setOauthBusy(true);
    const { data, error } = await supa.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath())}`,
        // Without this, Google silently reuses whatever account is already
        // signed into the browser instead of showing the account picker.
        queryParams: { prompt: "select_account" },
        // We navigate ourselves, once (below), rather than the SDK and us both
        skipBrowserRedirect: true,
      },
    });
    if (error) {
      setOauthBusy(false);
      console.error("signInWithOAuth error:", error);
      alert(`Couldn't start Google sign-in: ${error.message}`);
      return;
    }
    // Supabase returns a URL we need to navigate to. The SDK is supposed to
    // do this for us, but if popup-blockers / browser quirks intercept the
    // auto-redirect, we fall back to an explicit navigation.
    if (data?.url && typeof window !== "undefined") {
      window.location.assign(data.url);
    }
  }

  return (
    <div className="min-h-dvh bg-parchment text-ink flex flex-col">
      <header className="border-b border-line">
        <div className="mx-auto max-w-shell px-4 sm:px-6 py-4 flex items-center justify-between">
          <Link href="/">
            <Logo size={26} />
          </Link>
          <Link href="/" className="text-sm text-ink3 hover:text-ink">
            Back home
          </Link>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-2">
        {/* Left — form */}
        <section className="relative px-6 py-10 sm:py-16 flex items-center">
          <div className="w-full max-w-md mx-auto">
            <p className="eyebrow">B.L.E.S.S</p>
            <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-tight">
              {heading[mode]}
            </h1>
            <p className="text-ink2 mt-2">{sub[mode]}</p>

            {hasPendingProfile && (
              <div className="mt-4 rounded-md bg-forest/10 border border-forest/20 px-4 py-3 text-sm text-forest">
                Your onboarding answers are saved. Sign in to apply them to your profile.
              </div>
            )}

            {/* OAuth */}
            {(mode === "signin" || mode === "signup") && (
              <div className="mt-7 space-y-2.5">
                <button
                  onClick={() => oauth("google")}
                  disabled={oauthBusy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-line bg-bone px-4 py-2.5 text-[15px] font-medium hover:bg-ink/5 disabled:opacity-60"
                >
                  <GoogleIcon /> {oauthBusy ? "Opening Google…" : "Continue with Google"}
                </button>
                <div className="my-4 flex items-center gap-3 text-xs text-ink3">
                  <span className="h-px bg-line flex-1" />
                  or with email
                  <span className="h-px bg-line flex-1" />
                </div>
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Email" required>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@example.com"
                />
              </Field>

              {(mode === "signin" || mode === "signup") && (
                <Field label="Password" required hint={mode === "signin" ? undefined : "8+ characters"}>
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    minLength={8}
                    placeholder="••••••••"
                  />
                </Field>
              )}

              {err && (
                <p className="text-sm text-crisis bg-crisis/5 border border-crisis/30 rounded-md px-3 py-2">
                  {err}
                </p>
              )}
              {msg && (
                <p className="text-sm text-forest bg-forest/5 border border-forest/30 rounded-md px-3 py-2">
                  {msg}
                </p>
              )}

              <Button type="submit" full size="lg" disabled={busy}>
                {busy
                  ? "Working…"
                  : mode === "signin"
                  ? "Sign in"
                  : mode === "signup"
                  ? "Create account"
                  : mode === "magic"
                  ? "Send magic link"
                  : "Send reset link"}
              </Button>
            </form>

            {/* Mode switcher */}
            <div className="mt-6 space-y-2 text-sm">
              {mode === "signin" && (
                <>
                  <button
                    onClick={() => setMode("magic")}
                    className="text-terracotta hover:underline"
                  >
                    Email me a magic link instead
                  </button>
                  <div className="text-ink3">
                    No account yet?{" "}
                    <button
                      onClick={() => setMode("signup")}
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      Create one
                    </button>
                  </div>
                  <div className="text-ink3">
                    Forgot password?{" "}
                    <button
                      onClick={() => setMode("reset")}
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      Reset it
                    </button>
                  </div>
                </>
              )}
              {mode === "signup" && (
                <div className="text-ink3">
                  Already a member?{" "}
                  <button
                    onClick={() => setMode("signin")}
                    className="text-ink underline-offset-2 hover:underline"
                  >
                    Sign in
                  </button>
                </div>
              )}
              {(mode === "magic" || mode === "reset") && (
                <button
                  onClick={() => setMode("signin")}
                  className="text-terracotta hover:underline"
                >
                  ← Back to sign-in
                </button>
              )}
            </div>

            <p className="mt-8 text-xs text-ink3 leading-relaxed">
              By continuing you agree to our{" "}
              <Link href="/code-of-conduct" className="underline">Code of Conduct</Link>,{" "}
              <Link href="/code-of-conduct#coc10" className="underline">Terms</Link> and{" "}
              <Link href="/privacy" className="underline">Privacy Policy</Link>. ID
              verification is required before posting publicly — we'll set
              that up during onboarding.
            </p>
          </div>
        </section>

        {/* Right — hero panel (desktop only) */}
        <aside className="relative hidden lg:flex bg-ink text-bone p-12 overflow-hidden">
          <div className="absolute -top-10 -right-10 opacity-20 text-terracotta">
            <Sankofa size={520} />
          </div>
          <div className="relative z-10 flex flex-col justify-end">
            <p className="eyebrow text-bone/70">A note from us</p>
            <p className="font-display text-3xl mt-3 max-w-md leading-tight">
              "We were missing each other for a long time. This is the room we
              built so we'd stop missing each other."
            </p>
            <p className="mt-4 text-bone/70 text-sm">
              — The Cultural Therapy founding circle
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 16 19 13 24 13c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.6 8.3 6.3 14.7Z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.5-5.2l-6.2-5.2C29.5 35 26.9 36 24 36c-5.2 0-9.6-3.3-11.2-8l-6.5 5C9.4 39.6 16.2 44 24 44Z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4 5.6l6.2 5.2C41.6 36 44 30.5 44 24c0-1.3-.1-2.4-.4-3.5Z" />
    </svg>
  );
}

