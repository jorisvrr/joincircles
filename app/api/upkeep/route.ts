import { ready, same } from "@/lib/server/config";
import { upkeep } from "@/lib/server/upkeep";

export const maxDuration = 120;

/** Called by the schedule in vercel.json, which sends CRON_SECRET. To anyone else it doesn't exist. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (
    secret.length < 16 ||
    !same(request.headers.get("authorization") ?? "", "Bearer " + secret)
  )
    return new Response(null, { status: 404 });
  const headers = { "Cache-Control": "no-store" };
  if (!ready()) return Response.json({ ok: false }, { status: 503, headers });
  try {
    const ok = await upkeep();
    return Response.json({ ok }, { status: ok ? 200 : 503, headers });
  } catch {
    console.error("upkeep.failed");
    return Response.json({ ok: false }, { status: 500, headers });
  }
}
