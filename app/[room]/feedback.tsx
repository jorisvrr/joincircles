"use client";
/** What members told us: sort it, give it a priority, and follow it until it's done. */
import { useCallback, useEffect, useState } from "react";
import { feedbackKinds } from "@/lib/platform";
import { feedbackStatuses, priorities, type Command } from "@/lib/review";
import { Banner, Empty, Pill, Tabs, at, useRunner } from "./kit";

type Query = Omit<Extract<Command, { action: "feedback" }>, "action">;
type Item = {
  id: string;
  kind: keyof typeof kinds;
  body: string;
  rating: number | null;
  answers: Record<string, string>;
  screenshots: string[];
  screen: string;
  device: string;
  browser: string;
  version: string;
  created_at: string;
  status: (typeof feedbackStatuses)[number];
  priority: (typeof priorities)[number];
  staff_note: string;
  member: string | null;
  member_name: string | null;
};
const kinds = { ...feedbackKinds, survey: "Short survey" } as const;
const states: Record<string, string> = {
  open: "Open",
  new: "New",
  planned: "Planned",
  in_progress: "In progress",
  resolved: "Resolved",
  declined: "Not doing",
};
const questions: Record<string, string> = {
  best: "What they enjoy most",
  missing: "What’s missing",
  recommend: "Would they invite someone, and why",
};
const words = { low: "Low", normal: "Normal", high: "High" } as const;

export function Feedback({ openMember }: { openMember: (id: string) => void }) {
  const { busy, message, run } = useRunner();
  const [query, setQuery] = useState<Query>({ status: "open", kind: "" });
  const [items, setItems] = useState<Item[]>();
  const load = useCallback(
    async (q: Query) => {
      setQuery(q);
      const data = await run<{ items: Item[] }>({ action: "feedback", ...q });
      if (data) setItems(data.items);
    },
    [run],
  );
  useEffect(() => {
    void load({ status: "open", kind: "" });
  }, [load]);
  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Feedback</h1>
        <select
          className="narrow"
          aria-label="Kind"
          value={query.kind}
          data-set={!!query.kind || undefined}
          onChange={(e) => load({ ...query, kind: e.target.value as Query["kind"] })}
        >
          <option value="">Every kind</option>
          {Object.entries(kinds).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Banner message={message} />
      <Tabs
        label="Status"
        value={query.status}
        options={[...(["open", ...feedbackStatuses] as const).map((s) => [s, states[s]] as const), ["", "All"]]}
        onChange={(status) => load({ ...query, status })}
      />
      {items?.length ? (
        <ul className="cards spaced">
          {items.map((f) => (
            <li className="card" key={f.id + f.status + f.priority + f.kind}>
              <header>
                <strong>
                  {kinds[f.kind]}
                  {f.priority === "high" && " · high priority"}
                </strong>
                <Pill tone={"feedback-" + f.status}>{states[f.status]}</Pill>
              </header>
              <p className="muted">
                {f.member && f.member_name ? (
                  <button className="link inline" onClick={() => openMember(f.member!)}>
                    {f.member_name}
                  </button>
                ) : (
                  "A former member"
                )}{" "}
                · {at(f.created_at)}
                {f.rating ? ` · ${f.rating} out of 5` : ""}
              </p>
              {f.body && <p className="words">{f.body}</p>}
              {Object.entries(f.answers).map(([key, answer]) => (
                <div key={key}>
                  <p className="hint">{questions[key] ?? key}</p>
                  <p className="words">{answer}</p>
                </div>
              ))}
              {f.screenshots.length > 0 && (
                <ul className="shots">
                  {f.screenshots.map((url, i) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer">
                        {/* A private file on a link that lasts fifteen minutes. */}
                        <img src={url} alt={`Screenshot ${i + 1}, opens full size`} loading="lazy" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <p className="hint">{[f.screen, f.device, f.browser, f.version && "version " + f.version].filter(Boolean).join(" · ")}</p>
              <details className="propose">
                <summary>{f.staff_note ? "Note and status" : "Update"}</summary>
                <form
                  className="triage"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const done = await run(
                      {
                        action: "update-feedback",
                        feedback: f.id,
                        status: form.get("status") as Item["status"],
                        priority: form.get("priority") as Item["priority"],
                        kind: (form.get("kind") ?? f.kind) as Item["kind"],
                        note: String(form.get("note")),
                      },
                      "Feedback updated.",
                    );
                    if (done) await load(query);
                  }}
                >
                  <label className="control">
                    <span>Status</span>
                    <select name="status" defaultValue={f.status}>
                      {feedbackStatuses.map((s) => (
                        <option key={s} value={s}>
                          {states[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="control">
                    <span>Priority</span>
                    <select name="priority" defaultValue={f.priority}>
                      {priorities.map((p) => (
                        <option key={p} value={p}>
                          {words[p]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {f.kind !== "survey" && (
                    <label className="control">
                      <span>Kind</span>
                      <select name="kind" defaultValue={f.kind}>
                        {Object.entries(feedbackKinds).map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="control wide">
                    <span>Internal note</span>
                    <textarea name="note" rows={2} maxLength={2000} defaultValue={f.staff_note} placeholder="Members never see this" />
                  </label>
                  <button className="button button-primary small" disabled={busy}>
                    Save
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      ) : items ? (
        <Empty title="Nothing here" text="Feedback members send from their account appears here." />
      ) : null}
    </div>
  );
}
