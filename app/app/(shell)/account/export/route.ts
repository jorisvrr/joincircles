import { requireMember } from "@/lib/server/viewer";

/** Everything Circles keeps that belongs to this member, as one file. Five times a day at most. */
export async function GET() {
  const v = await requireMember("/app/account");
  const [{ data, error }, { data: me }, { data: affiliate }] = await Promise.all([
    v.supabase.rpc("export_my_data"),
    v.supabase.from("people").select("designation, verified").eq("id", v.id).maybeSingle(),
    v.supabase.from("affiliate_profiles").select("*").eq("member_id", v.id).maybeSingle(),
  ]);
  if (error)
    return new Response("Your information can't be downloaded right now. Try again tomorrow, or write to us.", { status: 429 });
  return new Response(JSON.stringify(
    { ...(data as object), recognition: { shown_as: me?.designation ?? v.member.designation, verified: !!me?.verified, affiliate_profile: affiliate ?? null } },
    null,
    2,
  ), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="circles-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
