import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookieOptions, platform } from "./lib/server/platform";

/** Only the member platform needs this. The public site and the review room have no member session. */
export const config = { matcher: ["/app", "/app/:path*"] };

/** Keeps a member's session fresh, and tells pages which address was asked for. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Lets a page send a signed-out visitor back where they were after signing in.
  request.headers.set("x-circles-path", pathname + search);
  let response = NextResponse.next({ request });
  const settings = platform();
  if (!settings) return response;
  const options = cookieOptions();
  const supabase = createServerClient(settings.url, settings.key, {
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
