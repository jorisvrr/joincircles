import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { note } from "@/lib/server/note";

const headers = { "Cache-Control": "private, no-store" };

/**
 * A short-lived access token for the browser's Realtime and Storage connections. The refresh
 * token stays in an HttpOnly cookie; this only ever returns the current access token.
 */
export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin")
    return Response.json({}, { status: 403, headers });
  if (!platform()) return Response.json({}, { status: 503, headers });
  const supabase = await memberClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return Response.json({}, { status: 401, headers });
  const { data } = await supabase.auth.getSession();
  if (!data.session) return Response.json({}, { status: 401, headers });
  return Response.json(
    { token: data.session.access_token, expiresAt: data.session.expires_at },
    { headers },
  );
}

/**
 * Signing out. A plain form post and a full page load, so nothing of the account stays in the
 * open page, and the photos this browser kept for it are cleared on the way out.
 */
export async function POST(request: Request) {
  // Only this site's own pages may sign someone out. A form post carries `Origin: null` under our
  // no-referrer policy, so the browser's Sec-Fetch-Site decides; older browsers must name our host.
  const h = request.headers;
  const site = h.get("sec-fetch-site");
  if (site ? site !== "same-origin" : URL.parse(h.get("origin") ?? "")?.host !== h.get("host"))
    return new Response(null, { status: 403, headers });
  const everywhere = (await request.formData().catch(() => null))?.get("scope") === "global";
  if (platform()) {
    const supabase = await memberClient();
    const { data } = await supabase.auth.getClaims();
    const who = data?.claims?.sub;
    await supabase.auth.signOut({ scope: everywhere ? "global" : "local" });
    if (everywhere && who) await note("signout.everywhere", who, request.headers);
  }
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: everywhere ? "/app?signed=everywhere" : "/app?signed=out", "Clear-Site-Data": '"cache"' },
  });
}
