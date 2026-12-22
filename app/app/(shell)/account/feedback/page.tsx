import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { FeedbackForm, Rating } from "@/components/app/feedback-form";
import { requireMember } from "@/lib/server/viewer";
import { sendSurvey } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Give feedback" };

export default async function Feedback({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const v = await requireMember("/app/account/feedback");
  const { from } = await searchParams;
  const { data: answered } = v.settings.survey ? await v.supabase.from("feedback").select("id").eq("kind", "survey").limit(1) : { data: null };
  return (
    <div className="page">
      <Head title="Give feedback" back={{ href: "/app/account", label: "Account" }} />
      {v.settings.survey && !answered?.length && (
        <section className="card" style={{ marginBottom: 28 }}>
          <h2 className="title3">A few questions</h2>
          <p className="footnote">Answer as many as you like.</p>
          <ActionForm action={sendSurvey} submit="Send answers" pending="Sending…">
            <Rating legend="How does Circles feel so far?" />
            <label className="field"><span>What do you enjoy most?</span><textarea name="best" maxLength={600} rows={2} /></label>
            <label className="field"><span>What's missing?</span><textarea name="missing" maxLength={600} rows={2} /></label>
            <label className="field"><span>Would you invite someone, and why?</span><textarea name="recommend" maxLength={600} rows={2} /></label>
          </ActionForm>
        </section>
      )}
      <FeedbackForm from={from ?? ""} />
    </div>
  );
}
