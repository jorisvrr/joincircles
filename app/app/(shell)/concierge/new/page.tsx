import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { createConciergeRequest } from "@/lib/actions/member";
import { conciergeCategories } from "@/lib/platform";

export const metadata: Metadata = { title: "Ask the concierge" };

export default async function NewRequest({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const v = await requireMember("/app/concierge/new");
  if (!v.settings.concierge) redirect("/app/concierge");
  const category = (await searchParams).category;
  return (
    <div className="page">
      <Head title="Ask the concierge" back={{ href: "/app/concierge", label: "Concierge" }} />
      <ActionForm action={createConciergeRequest} submit="Send to the team" pending="Sending…">
        <fieldset className="field">
          <legend>About</legend>
          <div className="chips">
            {Object.entries(conciergeCategories).map(([key, label]) => (
              <label className="chip" key={key}>
                <input type="radio" name="category" value={key} defaultChecked={(category ?? "dining") === key} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>In a line</span>
          <input name="title" maxLength={120} required placeholder="A quiet table for four on Friday" />
        </label>
        <label className="field">
          <span>Details</span>
          <textarea name="details" maxLength={2000} placeholder="Anything the team should know: preferences, budget, timing" />
        </label>
        <div className="grid2">
          <label className="field">
            <span>City</span>
            <input name="city" maxLength={80} defaultValue={v.profile.city} />
          </label>
          <label className="field">
            <span>Party size</span>
            <input name="party_size" type="number" inputMode="numeric" min={1} max={50} placeholder="Optional" />
          </label>
        </div>
        <div className="grid2">
          <label className="field">
            <span>Date</span>
            <input name="preferred_date" type="date" />
          </label>
          <label className="field">
            <span>Time</span>
            <input name="preferred_time" maxLength={60} placeholder="Around 20:00" />
          </label>
        </div>
        <p className="footnote">The team usually replies within a day. Only you and the concierge team see this request.</p>
      </ActionForm>
    </div>
  );
}
