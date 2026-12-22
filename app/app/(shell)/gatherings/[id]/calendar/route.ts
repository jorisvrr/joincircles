import { requireMember } from "@/lib/server/viewer";

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => line.match(/.{1,70}/gu)!.join("\r\n ");

/** An .ics file for one gathering. The exact place is included only for the host and confirmed guests. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const v = await requireMember("/app/gatherings/" + id);
  const { data: g } = await v.supabase.from("gatherings").select("id, title, summary, starts_at, ends_at, area, status, updated_at").eq("id", id).maybeSingle();
  if (!g) return new Response("Not found", { status: 404 });
  const { data: d } = await v.supabase.from("gathering_details").select("place").eq("gathering_id", id).maybeSingle();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Circles//Gatherings//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${g.id}@joincircles.vip`,
    `DTSTAMP:${stamp(g.updated_at)}`,
    `DTSTART:${stamp(g.starts_at)}`,
    `DTEND:${stamp(g.ends_at)}`,
    `SUMMARY:${escape(g.title)}`,
    `DESCRIPTION:${escape(g.summary || "A Circles gathering.")}`,
    `LOCATION:${escape(d?.place || g.area || "")}`,
    `STATUS:${g.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(fold);
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="circles-gathering.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
