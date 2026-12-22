import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Employees stay signed in this long after typing their email code, then log in again. */
const LOGIN_DAYS = 365;
const COOKIE_MAX_AGE = LOGIN_DAYS * 24 * 60 * 60;

/** When the current session's sign-in happened (seconds), from the access token's amr claim. */
function signedInAt(accessToken: string | undefined): number | null {
  try {
    const payload = JSON.parse(atob(accessToken!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const times = (payload.amr ?? []).map((a: { timestamp?: number }) => a.timestamp).filter(Number.isFinite);
    return times.length ? Math.min(...times) : null;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Cron endpoints authenticate with CRON_SECRET, not a login session.
  // The CEO calendar feed is protected by its secret token (Google Calendar polls it without a session).
  if (path.startsWith("/api/cron/") || path.startsWith("/api/calendar/")) {
    return NextResponse.next();
  }
  // Pages read the path (e.g. the portal layout, to skip the legal-documents gate on /legal itself).
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set("x-pathname", path);
    return NextResponse.next({ request: { headers } });
  };
  let response = next();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { maxAge: COOKIE_MAX_AGE },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = next();
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();
  let signedIn = !!user;
  if (user) {
    // getUser() verified the session; the token is only read for when this login happened.
    const { data: { session } } = await supabase.auth.getSession();
    const at = signedInAt(session?.access_token);
    if (at && Date.now() / 1000 - at > COOKIE_MAX_AGE) {
      await supabase.auth.signOut({ scope: "local" });
      signedIn = false;
    }
  }
  if (!signedIn && !path.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", path);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c)); // keep the sign-out's cookie clearing
    return redirect;
  }
  return response;
}

// The manifest is public: phones fetch it without the login cookies when installing the portal.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|ico|mp4|webm)$).*)"],
};
