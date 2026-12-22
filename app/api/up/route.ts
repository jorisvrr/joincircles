import { ready } from "@/lib/server/config";
import { db } from "@/lib/server/database";

/**
 * For an outside monitor: 200 when the site can reach its database, 503 when it can't. It says nothing
 * else, and asks the database at most once a minute per server, however often it is called.
 */
let last: { at: number; ok: boolean } | undefined;

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (!ready()) return Response.json({ ok: false }, { status: 503, headers });
  if (!last || Date.now() - last.at > 60_000) {
    let ok = false;
    try {
      await db()`select 1`;
      ok = true;
    } catch {
      console.error("up.database_unavailable");
    }
    last = { at: Date.now(), ok };
  }
  return Response.json({ ok: last.ok }, { status: last.ok ? 200 : 503, headers });
}
