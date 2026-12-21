import { requireMember } from "@/lib/server/viewer";

/** Everything Circles keeps that belongs to this member, as one file. Five times a day at most. */
export async function GET() {
  const v = await requireMember("/app/account");
  const { data, error } = await v.supabase.rpc("export_my_data");
  if (error)
    return new Response("Your information can't be downloaded right now. Try again tomorrow, or write to us.", { status: 429 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="circles-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
