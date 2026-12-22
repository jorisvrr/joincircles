import { viewer } from "@/lib/server/viewer";
import { displayName, people, verifiedOf } from "@/lib/server/data";
import { upcomingGatherings } from "@/lib/server/feed";

const headers = { "Cache-Control": "private, no-store" };

/**
 * What the right-hand column on a wide screen shows beside the network: what is coming up and who
 * the member might like to know. Asked for only by wide screens, so phones never pay for it.
 */
export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return Response.json({}, { status: 403, headers });
  const v = await viewer();
  if (!v || v.member.status !== "active" || !v.settings.open) return Response.json({}, { status: 401, headers });
  const [gatherings, ideas] = await Promise.all([
    upcomingGatherings(v, 3),
    v.settings.discovery ? v.supabase.rpc("introductions", { most: 3 }) : Promise.resolve({ data: null }),
  ]);
  const who = await people(v, (ideas.data ?? []).map((i) => i.id));
  return Response.json(
    {
      gatherings: gatherings.map((g) => ({ id: g.id, title: g.title, starts_at: g.starts_at, area: g.area })),
      people: (ideas.data ?? [])
        .filter((i) => who.has(i.id))
        .map((i) => {
          const p = who.get(i.id)!;
          return { handle: p.handle, name: displayName(p), headline: p.headline, avatar: p.avatar ?? null, designation: p.designation, verified: verifiedOf(p) };
        }),
    },
    { headers },
  );
}
