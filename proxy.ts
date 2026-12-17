import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/** Paths that belong to the member platform. Everything else is the public site or /admin. */
export const platformPath =
  /^\/(today|network|concierge|plans|search|messages|people|posts|gatherings|notifications|account|sign-in|forgot|join|activate|welcome|paused|auth|api\/session)(\/|$)/;
const shared = /^\/(_next|privacy|icon|apple-icon|favicon|robots|sitemap|app-icon|manifest\.webmanifest|sw\.js)/;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = request.headers.get("host")?.toLowerCase();
  const appHost = process.env.PLATFORM_HOST?.toLowerCase();
  const siteHost = process.env.SITE_HOST?.toLowerCase();
  const inPlatform = platformPath.test(pathname);

  // Two hosts only once both are configured (app.joincircles.vip needs DNS first).
  if (appHost && siteHost && host) {
    if (host === appHost && pathname === "/")
      return NextResponse.redirect(`https://${appHost}/today`);
    if (host === appHost && !inPlatform && !shared.test(pathname))
      return NextResponse.redirect(`https://${siteHost}${pathname}${search}`, 308);
    if (host === siteHost && inPlatform)
      return NextResponse.redirect(`https://${appHost}${pathname}${search}`, 308);
  }
  if (!inPlatform) return NextResponse.next();
  // Lets pages send a signed-out visitor back where they were after signing in.
  request.headers.set("x-circles-path", pathname + search);

  // Refresh the member's session so Server Components see a valid token.
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key || !process.env.PLATFORM) return response;
  const options = {
    httpOnly: true,
    secure: (process.env.VERCEL_ENV || "development") !== "development",
    sameSite: "lax" as const,
    path: "/",
  };
  const supabase = createServerClient(url, key, {
    cookieOptions: options,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options: o } of list)
          response.cookies.set(name, value, { ...o, ...options });
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  await supabase.auth.getClaims().catch(() => null);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|ico|svg|jpg|webp|txt)$).*)"],
};
