"use client";
/**
 * Reports and gatherings. There is no view of members' messages here: staff see a message only as
 * the excerpt copied into a report.
 */
import { useCallback, useEffect, useState } from "react";
import { gatheringCategories, gatheringVisibility, reportReasons } from "@/lib/platform";
import { reportStatuses } from "@/lib/review";
import { Banner, Empty, Pill, at, memberLabel, useRunner } from "./kit";

const reportLabel: Record<string, string> = { open: "Open", reviewing: "Reviewing", actioned: "Actioned", dismissed: "Dismissed" };
type ReportRow = {
  id: string;
  kind: string;
  reason: keyof typeof reportReasons;
  note: string;
  excerpt: string;
  status: string;
  created_at: string;
  resolution: string;
  target_id: string | null;
  reporter_name: string | null;
  reporter_handle: string | null;
  subject: string | null;
  subject_name: string | null;
  subject_handle: string | null;
  subject_status: string | null;
};
type GatheringRow = {
  id: string;
  title: string;
  category: keyof typeof gatheringCategories;
  visibility: keyof typeof gatheringVisibility;
  status: string;
  starts_at: string;
  capacity: number | null;
  area: string;
  host_name: string;
  host_handle: string | null;
  attending: number;
  requested: number;
};

export function Community() {
  const { busy, message, run } = useRunner();
  const [status, setStatus] = useState<"" | (typeof reportStatuses)[number]>("open");
  const [reports, setReports] = useState<ReportRow[]>();
  const [gatherings, setGatherings] = useState<GatheringRow[]>();
  const load = useCallback(
    async (s = status) => {
      const [r, g] = [
        await run<{ items: ReportRow[] }>({ action: "reports", status: s }),
        await run<{ items: GatheringRow[] }>({ action: "gatherings", upcoming: true }),
      ];
      if (r) setReports(r.items);
      if (g) setGatherings(g.items);
    },
    [status, run],
  );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Reports</h1>
      </div>
      <Banner message={message} />
      <div className="tabs" role="group" aria-label="Status">
        {(["open", "reviewing", "actioned", "dismissed", ""] as const).map((s) => (
          <button
            key={s || "all"}
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
              void load(s);
            }}
          >
            {s ? reportLabel[s] : "All"}
          </button>
        ))}
      </div>
      {reports && reports.length ? (
        <ul className="cards">
          {reports.map((r) => (
            <li key={r.id} className="card">
              <header>
                <strong>
                  {r.kind[0].toUpperCase() + r.kind.slice(1)} · {reportReasons[r.reason]}
                </strong>
                <Pill tone={r.status}>{reportLabel[r.status]}</Pill>
              </header>
              <p className="muted">
                About {r.subject_name ?? "a former member"}
                {r.subject_handle ? " (@" + r.subject_handle + ")" : ""}
                {r.subject_status && r.subject_status !== "active" ? ", " + memberLabel[r.subject_status].toLowerCase() : ""} · from{" "}
                {r.reporter_name ?? "a former member"} · {at(r.created_at)}
              </p>
              {r.note && <p>“{r.note}”</p>}
              {r.excerpt && (
                <blockquote>
                  <span className="hint">Copied when it was reported</span>
                  {r.excerpt}
                </blockquote>
              )}
              {r.resolution && <p className="muted">Resolution: {r.resolution}</p>}
              {(r.status === "open" || r.status === "reviewing") && (
                <form
                  className="report-actions"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                    const choice = submitter?.value ?? "reviewing";
                    const note = String(new FormData(e.currentTarget).get("note"));
                    const done =
                      choice === "remove"
                        ? await run({ action: "remove-content", report: r.id, note }, "Content removed.")
                        : await run(
                            { action: "resolve-report", report: r.id, outcome: choice as "reviewing" | "actioned" | "dismissed", note },
                            "Report updated.",
                          );
                    if (done) await load();
                  }}
                >
                  <input name="note" maxLength={1000} placeholder="Note for the record" aria-label="Note for the record" />
                  <div className="buttons">
                    {r.status === "open" && (
                      <button className="button button-secondary small" value="reviewing" disabled={busy}>Reviewing</button>
                    )}
                    {r.kind !== "member" && r.target_id && (
                      <button
                        className="button button-danger small"
                        value="remove"
                        disabled={busy}
                        onClick={(e) => {
                          if (!confirm("Remove this " + r.kind + " for everyone? A note is required.")) e.preventDefault();
                        }}
                      >
                        Remove {r.kind}
                      </button>
                    )}
                    <button className="button button-secondary small" value="actioned" disabled={busy}>Mark actioned</button>
                    <button className="button button-secondary small" value="dismissed" disabled={busy}>Dismiss</button>
                  </div>
                  <p className="hint">To suspend or revoke a member, open them in Members.</p>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : reports ? (
        <Empty title="Nothing to review" text="Reports from members appear here." />
      ) : null}

      <div className="heading">
        <h2>Upcoming gatherings</h2>
      </div>
      {gatherings && gatherings.length ? (
        <ul className="list">
          {gatherings.map((g) => (
            <li key={g.id} className="record static">
              <span className="name">
                <strong>{g.title}</strong>
                <span className="muted">
                  Hosted by {g.host_name}
                  {g.area ? " · " + g.area : ""}
                </span>
              </span>
              <span className="muted">
                {gatheringCategories[g.category]} · {gatheringVisibility[g.visibility]}
              </span>
              <span className="muted">
                {g.attending}
                {g.capacity ? " of " + g.capacity : ""} attending{g.requested ? " · " + g.requested + " asking" : ""}
              </span>
              <span className="muted">{g.status === "cancelled" ? "Cancelled" : at(g.starts_at)}</span>
              {g.status !== "cancelled" ? (
                <button
                  className="link"
                  disabled={busy}
                  onClick={async () => {
                    const note = prompt("Why is this gathering being cancelled? Guests are told it was cancelled.");
                    if (note?.trim() && (await run({ action: "cancel-gathering", gathering: g.id, note: note.trim() }, "Gathering cancelled.")))
                      await load();
                  }}
                >
                  Cancel
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      ) : gatherings ? (
        <Empty title="No upcoming gatherings" text="Gatherings members create appear here, without their private addresses." />
      ) : null}
    </div>
  );
}
