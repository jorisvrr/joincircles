import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { createPlan } from "@/lib/actions/member";
import { planKinds } from "@/lib/platform";

export const metadata: Metadata = { title: "Add a plan" };

export default async function NewPlan() {
  await requireMember("/app/plans/new");
  return (
    <div className="page">
      <Head title="Add a plan" back={{ href: "/app/plans", label: "Plans" }} />
      <ActionForm action={createPlan} submit="Add to plans">
        <input type="hidden" name="zone" value="+01:00" />
        <div className="grid2">
          <label className="field">
            <span>Kind</span>
            <select name="kind" defaultValue="arrangement">
              {Object.entries(planKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select name="status" defaultValue="saved">
              <option value="saved">Saved</option>
              <option value="draft">Draft</option>
              <option value="confirmed">Confirmed</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>Title</span>
          <input name="title" maxLength={120} required placeholder="Dinner at the harbour" />
        </label>
        <div className="grid2">
          <label className="field">
            <span>When (Amsterdam time)</span>
            <input name="starts_at" type="datetime-local" />
          </label>
          <label className="field">
            <span>Where</span>
            <input name="location" maxLength={200} />
          </label>
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea name="details" maxLength={2000} />
        </label>
        <p className="footnote">Plans you add are private to you. Nothing is booked.</p>
      </ActionForm>
    </div>
  );
}
