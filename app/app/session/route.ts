import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";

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
