import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Head, Resting } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { GatheringFields } from "@/components/app/gathering-form";
import { requireMember } from "@/lib/server/viewer";
import { toLocal } from "@/lib/time";
import { cancelGathering, updateGathering } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Edit gathering" };

export default async function EditGathering({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireMember("/app/gatherings/" + id + "/edit");
  if (!v.settings.gatherings) return <Resting title="Gatherings" icon="calendar">Gatherings are switched off just now. Nothing has been cancelled.</Resting>;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: g }, { data: d }] = await Promise.all([
    v.supabase.from("gatherings").select("*").eq("id", id).eq("host", v.id).neq("status", "cancelled").maybeSingle(),
    v.supabase.from("gathering_details").select("place, arrangements").eq("gathering_id", id).maybeSingle(),
  ]);
  if (!g) notFound();
  const hours = (Date.parse(g.ends_at) - Date.parse(g.starts_at)) / 3600_000;
  return (
    <div className="page">
      <Head title="Edit gathering" back={{ href: "/app/gatherings/" + id, label: g.title }} />
      <ActionForm action={updateGathering} submit="Save changes">
        <GatheringFields values={{ ...g, starts: toLocal(g.starts_at), hours, place: d?.place, arrangements: d?.arrangements }} />
      </ActionForm>
      <section className="section card">
        <h2 className="title3">Cancel this gathering</h2>
        <p className="footnote">Everyone invited, waiting or coming is told. This can't be undone.</p>
        <ActionForm action={cancelGathering} submit="Cancel gathering" pending="Cancelling…" danger>
          <input type="hidden" name="id" value={id} />
          <label className="field">
            <span>A note for guests</span>
            <input name="note" maxLength={500} placeholder="Optional" />
          </label>
        </ActionForm>
      </section>
    </div>
  );
}
