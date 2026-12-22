import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionButton, ActionForm } from "@/components/app/form";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { ago, longWhen } from "@/lib/server/data";
import { answerProposal, cancelConcierge, conciergeReply } from "@/lib/actions/member";
import { conciergeCategories, conciergeStatus } from "@/lib/platform";

export const metadata: Metadata = { title: "Request" };
const steps = ["submitted", "under_review", "awaiting_member", "confirmed", "completed"] as const;

export default async function Request({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { id } = await params;
  const { sent } = await searchParams;
  const v = await requireMember("/app/concierge/" + id);
  if (!v.settings.concierge) redirect("/app/concierge");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: r }, { data: messages }, { data: proposals }] = await Promise.all([
    v.supabase.from("concierge_requests").select("*").eq("id", id).maybeSingle(),
    v.supabase.from("concierge_messages").select("id, from_member, body, created_at").eq("request_id", id).order("created_at"),
    v.supabase.from("concierge_proposals").select("*").eq("request_id", id).order("created_at"),
  ]);
  if (!r) notFound();
  const done = r.status === "completed" || r.status === "cancelled";
  const at = steps.indexOf(r.status as (typeof steps)[number]);
  return (
    <div className="page">
      <Link className="back" href="/app/concierge"><Icon name="back" />Concierge</Link>
      {sent && <p className="notice success" style={{ marginTop: 8 }}>Sent to the concierge team. You'll get a notification when they reply.</p>}
      <p className="eyebrow" style={{ marginTop: 12 }}>{conciergeCategories[r.category as keyof typeof conciergeCategories]}</p>
      <h1 className="gathering-title">{r.title}</h1>
      <p className="secondary" style={{ margin: 0 }}>{[r.city, r.preferred_date, r.preferred_time, r.party_size ? `${r.party_size} people` : null].filter(Boolean).join(" · ")}</p>
      {r.details && <p style={{ whiteSpace: "pre-wrap" }}>{r.details}</p>}

      <ol className="card" aria-label="Status" style={{ listStyle: "none", margin: "16px 0", display: "grid", gap: 10 }}>
        {r.status === "cancelled" ? (
          <li className="pill warn" style={{ justifySelf: "start" }}>Cancelled</li>
        ) : (
          steps.map((s, i) => (
            <li key={s} style={{ display: "flex", gap: 10, alignItems: "center", color: i <= at ? "var(--label)" : "var(--label-3)" }} aria-current={i === at ? "step" : undefined}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: i <= at ? "var(--accent)" : "var(--fill)" }} />
              {s === "awaiting_member" ? "Waiting for your answer" : conciergeStatus[s]}
            </li>
          ))
        )}
      </ol>

      {(proposals ?? []).map((p) => (
        <section key={p.id} className="card section">
          <p className="eyebrow">Suggested by the team</p>
          <h2 className="title3 serif" style={{ fontSize: 24 }}>{p.title}</h2>
          <p className="secondary" style={{ margin: "4px 0" }}>{[p.starts_at ? longWhen(p.starts_at) : null, p.location].filter(Boolean).join(" · ")}</p>
          {p.details && <p style={{ whiteSpace: "pre-wrap" }}>{p.details}</p>}
          {p.status === "proposed" && !done ? (
            <div className="btn-row">
              <ActionButton className="btn primary" action={answerProposal.bind(null, p.id, true)}>Accept</ActionButton>
              <ActionButton className="btn" action={answerProposal.bind(null, p.id, false)}>Decline</ActionButton>
            </div>
          ) : (
            <span className={"pill" + (p.status === "accepted" ? " good" : "")}>{p.status === "accepted" ? "Accepted · in your Plans" : p.status === "declined" ? "Declined" : "No longer available"}</span>
          )}
        </section>
      ))}

      <section className="section" aria-label="Conversation with the concierge team">
        <p className="list-label">Conversation</p>
        <div className="thread" style={{ padding: 0 }}>
          {(messages ?? []).map((m) => (
            <div key={m.id} style={{ display: "contents" }}>
              <div className={"msg" + (m.from_member ? " mine" : "")}>{m.body}</div>
              <p className={"msg-meta" + (m.from_member ? " mine" : "")}>{m.from_member ? "You" : "Circles concierge"} · {ago(m.created_at)}</p>
            </div>
          ))}
          {!messages?.length && <p className="footnote">The team will reply here.</p>}
        </div>
        {!done && (
          <ActionForm action={conciergeReply} submit="Send" pending="Sending…">
            <input type="hidden" name="request" value={id} />
            <label className="field">
              <span className="sr-only">Message to the team</span>
              <textarea name="body" maxLength={4000} required placeholder="Message the concierge team" style={{ minHeight: 80 }} />
            </label>
          </ActionForm>
        )}
      </section>
      {!done && (
        <p style={{ textAlign: "center", marginTop: 24 }}>
          <ActionButton className="btn danger" action={cancelConcierge.bind(null, id)} confirm="Cancel this request?">Cancel request</ActionButton>
        </p>
      )}
    </div>
  );
}
