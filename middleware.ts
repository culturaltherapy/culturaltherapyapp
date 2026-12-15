import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PUBLIC_PATHS = ["/", "/signin", "/onboarding", "/auth/callback", "/auth/confirm", "/privacy", "/code-of-conduct"];

// The app's old address. Members with an old bookmark or home-screen icon
// were signing in there, but Google sign-in can only finish on the real
// address, so they came back signed out. Send them to the real address.
const OLD_HOSTS = ["culturaltherapyapp.vercel.app"];
const LIVE_ORIGIN = "https://www.culturaltherapy.app";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const host = (request.headers.get("host") ?? "").toLowerCase();
  if (OLD_HOSTS.includes(host)) {
    return NextResponse.redirect(`${LIVE_ORIGIN}${pathname}${request.nextUrl.search}`, 308);
  }

  // Always allow public paths and static assets
  if (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase isn't configured, let everything through (dev mode)
  if (!url || !key) return NextResponse.next();

  const response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list: { name: string; value: string; options?: Record<string, unknown> }[]) =>
        list.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2])
        )
    }
  });

  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    const redirect = new URL("/signin", request.url);
    redirect.searchParams.set("next", pathname);
    return NextResponse.redirect(redirect);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|logo.png|manifest.json|robots.txt).*)"
  ]
};
