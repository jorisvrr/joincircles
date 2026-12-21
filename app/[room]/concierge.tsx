"use client";
/** The concierge queue. The concierge itself opens with its switch under Platform; requests stay readable. */
import { useCallback, useEffect, useState } from "react";
import { Back, Chevron } from "@/components/brand";
import { conciergeCategories, conciergeStatus } from "@/lib/platform";
import { conciergeStatuses } from "@/lib/review";
import { fromLocal } from "@/lib/time";
import { Banner, Empty, Pill, at, on, useRunner } from "./kit";

const conciergeLabel: Record<string, string> = { ...conciergeStatus, awaiting_member: "Awaiting member" };
type RequestRow = {
  id: string;
  category: keyof typeof conciergeCategories;
  title: string;
  city: string;
  preferred_date: string | null;
  status: string;
  updated_at: string;
  member_name: string;
  member_handle: string | null;
  member_number: number;
  last_from_member: boolean | null;
};
type RequestRecord = {
  request: {
    id: string;
    category: keyof typeof conciergeCategories;
    title: string;
    details: string;
    city: string;
    preferred_date: string | null;
    preferred_time: string;
    party_size: number | null;
    status: (typeof conciergeStatuses)[number];
    created_at: string;
  };
  member: { full_name: string; handle: string | null; number: number; city: string };
  messages: { id: string; from_member: boolean; body: string; created_at: string }[];
  proposals: { id: string; title: string; details: string; starts_at: string | null; ends_at: string | null; location: string; status: string; created_at: string }[];
  notes: { body: string; created_at: string; author: string }[];
};
/** datetime-local (Amsterdam) to ISO; Circles plans in Amsterdam time. */
const amsterdam = (local: string) => fromLocal(local)?.toISOString() ?? "";

export function Concierge() {
  const { busy, message, run } = useRunner();
  const [status, setStatus] = useState<"" | (typeof conciergeStatuses)[number]>("");
  const [list, setList] = useState<RequestRow[]>();
  const [open, setOpen] = useState<RequestRecord>();
  const load = useCallback(
    async (s = status) => {
      const data = await run<{ items: RequestRow[] }>({ action: "concierge", status: s });
      if (data) setList(data.items);
    },
    [status, run],
  );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const show = async (id: string) => {
    const data = await run<RequestRecord>({ action: "concierge-request", request: id });
    if (data) setOpen(data);
  };

  if (open) {
    const r = open.request;
    const closed = r.status === "completed" || r.status === "cancelled";
    return (
      <article className="detail" aria-busy={busy}>
        <button className="link back" onClick={() => { setOpen(undefined); void load(); }}>
          <Back /> Concierge
        </button>
        <Banner message={message} />
        <header className="who">
          <div>
            <h1>{r.title}</h1>
            <p className="muted">
              {conciergeCategories[r.category]} · {open.member.full_name}
              {open.member.handle ? " (@" + open.member.handle + ")" : ""} · Received {at(r.created_at)}
            </p>
          </div>
          <Pill tone={r.status}>{conciergeLabel[r.status]}</Pill>
        </header>
        <div className="columns">
          <div className="answers">
            <section>
              <h2 className="eyebrow">Request</h2>
              <dl>
                <div><dt>Details</dt><dd>{r.details || "—"}</dd></div>
                <div><dt>Where</dt><dd>{r.city || "—"}</dd></div>
                <div><dt>When</dt><dd>{[on(r.preferred_date), r.preferred_time].filter((v) => v && v !== "—").join(", ") || "—"}</dd></div>
                <div><dt>Party</dt><dd>{r.party_size ?? "—"}</dd></div>
              </dl>
            </section>
            <section>
              <h2 className="eyebrow">Conversation with the member</h2>
              {open.messages.length ? (
                <ol className="thread">
                  {open.messages.map((m) => (
                    <li key={m.id} data-from={m.from_member ? "member" : "staff"}>
                      <p>{m.body}</p>
                      <span className="muted">{(m.from_member ? open.member.full_name : "Concierge") + " · " + at(m.created_at)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No messages yet.</p>
              )}
              {!closed && (
                <form
                  className="reply"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const body = String(new FormData(form).get("body"));
                    if (await run({ action: "concierge-reply", request: r.id, body }, "Reply sent.")) {
                      form.reset();
                      await show(r.id);
                    }
                  }}
                >
                  <label className="control">
                    <span>Reply to the member</span>
                    <textarea name="body" rows={3} maxLength={4000} required />
                  </label>
                  <button className="button button-primary small" disabled={busy}>Send reply</button>
                </form>
              )}
            </section>
            <section>
              <h2 className="eyebrow">Proposals</h2>
              {open.proposals.length ? (
                <ol className="timeline">
                  {open.proposals.map((p) => (
                    <li key={p.id}>
                      <strong>{p.title}</strong>
                      <span className="muted">
                        {p.status[0].toUpperCase() + p.status.slice(1)}
                        {p.starts_at ? " · " + at(p.starts_at) : ""}
                        {p.location ? " · " + p.location : ""}
                      </span>
                      {p.details && <p>{p.details}</p>}
                      {p.status === "proposed" && (
                        <button
                          className="link"
                          disabled={busy}
                          onClick={async () => {
                            if (await run({ action: "concierge-withdraw", proposal: p.id }, "Proposal withdrawn.")) await show(r.id);
                          }}
                        >
                          Withdraw
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No proposals yet.</p>
              )}
              {!closed && (
                <details className="propose">
                  <summary>Propose an arrangement</summary>
                  <form
                    className="card"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const f = new FormData(form);
                      const done = await run(
                        {
                          action: "concierge-propose",
                          request: r.id,
                          title: String(f.get("title")),
                          details: String(f.get("details")),
                          starts: amsterdam(String(f.get("starts"))),
                          ends: amsterdam(String(f.get("ends"))),
                          location: String(f.get("location")),
                        },
                        "Proposal sent. The member can accept or decline it.",
                      );
                      if (done) {
                        form.reset();
                        await show(r.id);
                      }
                    }}
                  >
                    <label className="control"><span>Title</span><input name="title" maxLength={120} required /></label>
                    <label className="control"><span>Details</span><textarea name="details" rows={3} maxLength={2000} /></label>
                    <div className="pair">
                      <label className="control"><span>Starts (Amsterdam)</span><input name="starts" type="datetime-local" /></label>
                      <label className="control"><span>Ends</span><input name="ends" type="datetime-local" /></label>
                    </div>
                    <label className="control"><span>Location</span><input name="location" maxLength={200} /></label>
                    <button className="button button-primary small" disabled={busy}>Send proposal</button>
                    <p className="hint">Accepting adds it to the member’s Plans. Nothing is booked or paid through Circles.</p>
                  </form>
                </details>
              )}
            </section>
          </div>
          <aside className="panel">
            <form
              className="card"
              key={r.status}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const next = f.get("status") as (typeof conciergeStatuses)[number];
                if (next === r.status) return;
                if (await run({ action: "concierge-status", request: r.id, status: next, note: String(f.get("note")) }, "Status updated.")) await show(r.id);
              }}
            >
              <h2>Status</h2>
              <label className="control">
                <span>Status the member sees</span>
                <select name="status" defaultValue={r.status}>
                  {conciergeStatuses.map((s) => (
                    <option key={s} value={s}>{conciergeLabel[s]}</option>
                  ))}
                </select>
              </label>
              <label className="control">
                <span>Note for the record</span>
                <input name="note" maxLength={1000} placeholder="Optional" />
              </label>
              <button className="button button-primary button-block" disabled={busy}>Update status</button>
            </form>
            <section className="history">
              <h2 className="eyebrow">Internal notes</h2>
              <p className="hint">Staff only. The member never sees these.</p>
              {open.notes.length > 0 && (
                <ol>
                  {open.notes.map((n, i) => (
                    <li key={i}>
                      <strong>{n.author}</strong>
                      <span className="muted">{at(n.created_at)}</span>
                      <p>{n.body}</p>
                    </li>
                  ))}
                </ol>
              )}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  if (await run({ action: "concierge-note", request: r.id, body: String(new FormData(form).get("body")) }, "Note added.")) {
                    form.reset();
                    await show(r.id);
                  }
                }}
              >
                <label className="control">
                  <span>Add a note</span>
                  <textarea name="body" rows={2} maxLength={2000} required />
                </label>
                <button className="button button-secondary small" disabled={busy}>Add note</button>
              </form>
            </section>
          </aside>
        </div>
      </article>
    );
  }

  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Concierge</h1>
      </div>
      <Banner message={message} />
      <div className="tabs" role="group" aria-label="Status">
        {(["", ...conciergeStatuses] as const).map((s) => (
          <button
            key={s || "all"}
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
              void load(s);
            }}
          >
            {s ? conciergeLabel[s] : "All"}
          </button>
        ))}
      </div>
      {list && list.length ? (
        <ul className="list">
          {list.map((r) => (
            <li key={r.id}>
              <button className="record" onClick={() => show(r.id)}>
                <span className="name">
                  <strong>{r.title}</strong>
                  <span className="muted">
                    {r.member_name}
                    {r.last_from_member ? " · waiting for a reply" : ""}
                  </span>
                </span>
                <span className="muted">{conciergeCategories[r.category]}</span>
                <span><Pill tone={r.status}>{conciergeLabel[r.status]}</Pill></span>
                <span className="muted">{at(r.updated_at)}</span>
                <Chevron />
              </button>
            </li>
          ))}
        </ul>
      ) : list ? (
        <Empty title="No requests" text="Requests members send to the concierge appear here." />
      ) : null}
    </div>
  );
}
