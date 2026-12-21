"use client";
import { useEffect, useRef, useState } from "react";
import { Back, Chevron, Orbit } from "@/components/brand";
import {
  labels,
  roles,
  sources,
  statuses,
  industries,
  display,
  type Field,
} from "@/lib/application";
import {
  BATCH,
  PAGE,
  empty,
  type Activity,
  type Command,
  type Detail,
  type Filters,
  type Results,
} from "@/lib/review";
import { send as call } from "./send";

type Status = (typeof statuses)[number];
const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
function ago(value: string) {
  const days = Math.round((new Date(value).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "Today";
  if (days > -7) return relative.format(days, "day").replace(/^./, (c) => c.toUpperCase());
  return day.format(new Date(value));
}
const selects = {
  industry: { label: "Industry", list: industries },
  role: { label: "Role", list: roles },
  source: { label: "Source", list: sources },
} as const;
const errors: Record<number, string> = {
  400: "Check the form and try again.",
  401: "Sign in with an authorised account.",
  403: "Access denied.",
  404: "This application no longer exists.",
  409: "This record changed. Reopen it before making changes.",
  413: "This request is too large.",
  502: "The email couldn’t go out. Try again later.",
  429: "Too many attempts. Please wait 15 minutes before trying again.",
};
const groups: { title: string; fields: Field[] }[] = [
  { title: "Profile", fields: ["role", "industries", "city", "country", "travel"] },
  {
    title: "Work",
    fields: ["projects", "website", "workNote", "instagram", "linkedin", "social"],
  },
  {
    title: "Circles",
    fields: ["motivation", "benefits", "contribution", "source", "referral", "comments"],
  },
  { title: "Contact", fields: ["email", "whatsapp"] },
];

export function StatusPill({ status }: { status: string }) {
  return (
    <span className="pill" data-status={status}>
      {status}
    </span>
  );
}

const IDLE = 30 * 60_000;

function Names({ list }: { list: string[] }) {
  return list.map((name, i) => (
    <span key={name}>
      {i > 0 && ", "}
      <code>{name}</code>
    </span>
  ));
}

const actions: Record<string, string> = {
  "session.started": "Signed in",
  "authenticator.added": "Authenticator added",
  "signin.refused": "Sign-in refused",
  "signin.limited": "Too many attempts, blocked",
  "code.refused": "Wrong one-time code",
  "access.denied": "Access denied",
  "application.opened": "Opened an application",
  "application.reviewed": "Reviewed an application",
  "application.deleted": "Deleted an application",
  "applications.exported": "Exported a CSV",
  "email.requested": "Sent a confirmation again",
};
/** The audit log: who did what in this room, and who was turned away. */
function ActivityLog({
  log,
  back,
  open,
  turn,
}: {
  log: Activity & { page: number };
  back: () => void;
  open: (id: string) => void;
  turn: (page: number) => void;
}) {
  return (
    <section className="activity">
      <button className="link back" onClick={back}>
        <Back /> Applications
      </button>
      <h1>Activity</h1>
      <p className="muted">Everything done here, and every refused sign-in. Kept for 12 months; it can’t be edited.</p>
      {log.items.length ? (
        <ol>
          {log.items.map((row) => (
            <li key={row.id} data-refused={/refused|limited|denied/.test(row.action) || undefined}>
              <strong>{actions[row.action] ?? row.action}</strong>
              <span className="about">
                {row.name && row.application_id ? (
                  <button className="link inline" onClick={() => open(row.application_id!)}>
                    {row.name}
                  </button>
                ) : row.application_id ? (
                  "Application " + row.application_id.slice(0, 8)
                ) : null}
                {row.detail && <span>{row.detail}</span>}
              </span>
              <span className="muted">
                {!row.actor ? "Not signed in" : row.actor === log.me ? "You" : "User " + row.actor.slice(0, 8)}
              </span>
              <time className="muted" dateTime={row.at}>
                {stamp.format(new Date(row.at))}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Nothing on this page.</p>
      )}
      {(log.page > 0 || log.more) && (
        <nav className="pager" aria-label="Pages">
          <button className="button button-secondary small" disabled={!log.page} onClick={() => turn(log.page - 1)}>
            Newer
          </button>
          <button className="button button-secondary small" disabled={!log.more} onClick={() => turn(log.page + 1)}>
            Older
          </button>
        </nav>
      )}
    </section>
  );
}

export default function Dashboard() {
  const [results, setResults] = useState<Results>();
  const [detail, setDetail] = useState<Detail>();
  const [filters, setFilters] = useState<Filters>(empty);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [activity, setActivity] = useState<Activity & { page: number }>();
  const listScroll = useRef(0);
  const app = detail?.app;
  const confirmation = detail?.emails.find((e) => e.kind === "confirmation");

  /* Clears what is on screen, then lets the server decide what to show instead. */
  function leave() {
    setResults(undefined);
    setDetail(undefined);
    setActivity(undefined);
    location.reload();
  }
  /* The session ends after half an hour without activity; the screen shouldn't outlive it. */
  useEffect(() => {
    let timer = setTimeout(leave, IDLE);
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(leave, IDLE);
    };
    for (const event of ["pointerdown", "keydown"]) addEventListener(event, restart);
    return () => {
      clearTimeout(timer);
      for (const event of ["pointerdown", "keydown"]) removeEventListener(event, restart);
    };
  }, []);
  async function run(command: Command) {
    setMessage("");
    setBusy(true);
    try {
      const response = await call(command);
      let scroll: number | null = 0;
      switch (command.action) {
        case "logout":
          leave();
          return;
        case "export": {
          const url = URL.createObjectURL(await response.blob());
          const a = document.createElement("a");
          a.href = url;
          a.download =
            "circles-applications-" +
            new Date().toISOString().slice(0, 10) +
            (command.batch ? "-" + (command.batch + 1) : "") +
            ".csv";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          scroll = null;
          break;
        }
        case "detail":
          setActivity(undefined);
          if (!detail) listScroll.current = window.scrollY;
          setDetail(await response.json());
          setConfirming(false);
          break;
        case "activity":
          setDetail(undefined);
          setActivity({ ...(await response.json()), page: command.page });
          break;
        case "resend":
          setDetail(await (await call({ action: "detail", id: command.id })).json());
          setMessage("Confirmation sent.");
          scroll = null;
          break;
        case "review":
          setDetail(await (await call({ action: "detail", id: command.id })).json());
          setMessage("Review saved.");
          scroll = null;
          break;
        default: {
          const back = command.action === "list" && !!detail;
          const list =
            command.action === "list"
              ? command
              : { action: "list" as const, filters, page: 0 };
          const res = command.action === "list" ? response : await call(list);
          setResults(await res.json());
          setDetail(undefined);
          setActivity(undefined);
          setFilters(list.filters);
          setPage(list.page);
          if (command.action === "delete") setMessage("Application deleted.");
          if (back) scroll = listScroll.current;
        }
      }
      if (scroll !== null) requestAnimationFrame(() => window.scrollTo(0, scroll));
    } catch (status) {
      if (status === 401 || status === 403) return leave();
      setMessage(
        errors[Number(status)] || "Review service unavailable. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run({ action: "list", filters: empty, page: 0 });
  }, []);

  const alert = message && (
    <p
      className="banner"
      role={/saved|deleted|sent/.test(message) ? "status" : "alert"}
      data-tone={/saved|deleted|sent/.test(message) ? "ok" : "error"}
    >
      {message}
    </p>
  );

  if (!results)
    return (
      <main className="admin signin" aria-busy={busy}>
        {alert || <span className="spinner" role="status" aria-label="Loading" />}
      </main>
    );

  const total = Object.values(results.counts).reduce((a, b) => a + (b ?? 0), 0);
  const active = Object.entries(filters).some(([k, v]) => k !== "status" && v);
  const batches = Math.ceil(results.total / BATCH);
  const max = Math.max(1, ...results.distribution.map((r) => r.count));

  return (
    <div className="admin" aria-busy={busy}>
      <header className="topbar">
        <div className="inner">
          <span className="brand">
            <Orbit />
            <span>Review</span>
          </span>
          {busy && <span className="loading" aria-hidden="true" />}
          <button
            className="link"
            disabled={busy}
            aria-current={activity ? "page" : undefined}
            onClick={() => run({ action: "activity", page: 0 })}
          >
            Activity
          </button>
          <button className="link" disabled={busy} onClick={() => run({ action: "logout" })}>
            Sign out
          </button>
        </div>
      </header>
      <main className="inner">
        {alert}
        <fieldset disabled={busy}>
          {activity ? (
            <ActivityLog
              log={activity}
              back={() => run({ action: "list", filters, page })}
              open={(id) => run({ action: "detail", id })}
              turn={(to) => run({ action: "activity", page: to })}
            />
          ) : app && detail ? (
            <article className="detail">
              <button
                className="link back"
                onClick={() => run({ action: "list", filters, page })}
              >
                <Back /> Applications
              </button>
              <header className="who">
                <div>
                  <h1>{app.fullName}</h1>
                  <p className="muted">
                    {app.city}, {app.country} · Received {stamp.format(new Date(app.created_at))}
                  </p>
                </div>
                <StatusPill status={app.status} />
              </header>
              <div className="columns">
                <div className="answers">
                  {groups.map((group) => (
                    <section key={group.title}>
                      <h2 className="eyebrow">{group.title}</h2>
                      <dl>
                        {group.fields.map((k) => {
                          const value = display(app[k]);
                          if (!value && (k === "referral" || k === "comments")) return null;
                          return (
                            <div key={k}>
                              <dt>{labels[k]}</dt>
                              <dd className={value ? undefined : "none"}>{value || "—"}</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </section>
                  ))}
                  <section>
                    <h2 className="eyebrow">Record</h2>
                    <dl>
                      <div>
                        <dt>Reference</dt>
                        <dd className="mono">{app.id}</dd>
                      </div>
                      <div>
                        <dt>Form</dt>
                        <dd>Version {app.form_version}</dd>
                      </div>
                      <div>
                        <dt>Notice {app.notice_version}</dt>
                        <dd>Acknowledged {stamp.format(new Date(app.acknowledged_at))}</dd>
                      </div>
                      <div>
                        <dt>Confirmation email</dt>
                        <dd>
                          {confirmation?.state === "sent" ? (
                            "Sent " + stamp.format(new Date(confirmation.updated_at))
                          ) : (
                            <>
                              Not sent{" "}
                              <button className="link inline" onClick={() => run({ action: "resend", id: app.id })}>
                                Send now
                              </button>
                            </>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>News by email</dt>
                        <dd>{app.marketing ? "Opted in" : "No"}</dd>
                      </div>
                    </dl>
                  </section>
                </div>
                <aside className="panel">
                  <form
                    className="card"
                    key={app.version}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const status = f.get("status") as Status,
                        note = String(f.get("note")).trim();
                      if (status !== app.status || note)
                        void run({
                          action: "review",
                          id: app.id,
                          version: app.version,
                          status,
                          note,
                        });
                      else setMessage("Enter a note or change the status.");
                    }}
                  >
                    <h2>Private review</h2>
                    <label className="control">
                      <span>Review status</span>
                      <select name="status" defaultValue={app.status}>
                        {statuses.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <label className="control">
                      <span>Private note</span>
                      <textarea
                        name="note"
                        maxLength={3000}
                        rows={3}
                        placeholder="Factual and limited to the decision"
                      />
                    </label>
                    <button className="button button-primary button-block">Save review</button>
                    <p className="hint">
                      Saving sends nothing to the applicant and creates no account.
                    </p>
                  </form>
                  <section className="history">
                    <h2 className="eyebrow">History</h2>
                    {detail.history.length ? (
                      <ol>
                        {detail.history.map((h) => (
                          <li key={h.id}>
                            <strong>
                              {h.previous === h.status ? "Note" : h.previous + " → " + h.status}
                            </strong>
                            <span className="muted">
                              {stamp.format(new Date(h.created_at))} · Reviewer {h.reviewer.slice(0, 8)}
                            </span>
                            {h.note && <p>{h.note}</p>}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="muted">No reviews yet.</p>
                    )}
                  </section>
                  <details className="danger" onToggle={() => setConfirming(false)}>
                    <summary>Delete application</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!confirming) return setConfirming(true);
                        void run({
                          action: "delete",
                          id: app.id,
                          version: app.version,
                          confirm: "DELETE",
                        });
                      }}
                    >
                      <label className="control">
                        <span>
                          Type DELETE to permanently erase this application and all review
                          notes. This can’t be undone.
                        </span>
                        <input pattern="DELETE" required autoComplete="off" spellCheck={false} />
                      </label>
                      <button className="button button-danger button-block">
                        {confirming ? "Confirm permanent deletion" : "Delete permanently"}
                      </button>
                    </form>
                  </details>
                </aside>
              </div>
            </article>
          ) : (
            <>
              <div className="heading">
                <h1>Applications</h1>
                <div className="exports">
                  {batches <= 1 ? (
                    <button
                      className="button button-secondary small"
                      disabled={!results.total}
                      onClick={() => run({ action: "export", filters, batch: 0 })}
                    >
                      Export CSV
                    </button>
                  ) : (
                    Array.from({ length: batches }, (_, batch) => (
                      <button
                        key={batch}
                        className="button button-secondary small"
                        onClick={() => run({ action: "export", filters, batch })}
                      >
                        Export CSV {batch * BATCH + 1}–{Math.min(results.total, (batch + 1) * BATCH)}
                      </button>
                    ))
                  )}
                </div>
              </div>
              <p className="intake" data-open={!results.waiting.length || undefined}>
                {results.waiting.length ? (
                  <>
                    The application form is <strong>closed</strong>. Still to set in Vercel:{" "}
                    <Names list={results.waiting} />.
                  </>
                ) : (
                  <>
                    The application form is <strong>open</strong>.
                  </>
                )}
              </p>
              {results.mail.length > 0 && (
                <p className="intake">
                  Emails are <strong>off</strong>. Still to set in Vercel: <Names list={results.mail} />.
                </p>
              )}
              <div className="tabs" role="group" aria-label="Status">
                {(["", ...statuses] as const).map((s) => (
                  <button
                    key={s || "all"}
                    aria-pressed={filters.status === s}
                    onClick={() => run({ action: "list", filters: { ...filters, status: s }, page: 0 })}
                  >
                    {s || "All"}
                    <span className="count">{s ? (results.counts[s] ?? 0) : total}</span>
                  </button>
                ))}
              </div>
              <form
                className="filters"
                key={JSON.stringify(filters)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(new FormData(e.currentTarget)) as Filters;
                  void run({ action: "list", filters: { ...data, status: filters.status }, page: 0 });
                }}
              >
                <input
                  type="search"
                  aria-label="Name or email"
                  placeholder="Name or email"
                  name="search"
                  defaultValue={filters.search}
                  maxLength={254}
                />
                <input
                  type="search"
                  aria-label="City or country"
                  placeholder="City or country"
                  name="location"
                  defaultValue={filters.location}
                  maxLength={100}
                />
                {Object.entries(selects).map(([field, { label, list }]) => (
                  <select
                    aria-label={label}
                    key={field}
                    name={field}
                    defaultValue={filters[field as keyof Filters]}
                    data-set={!!filters[field as keyof Filters] || undefined}
                  >
                    <option value="">Any {label.toLowerCase()}</option>
                    {list.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ))}
                <div className="filter-actions">
                  <button className="button button-primary small">Filter</button>
                  {active && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        run({ action: "list", filters: { ...empty, status: filters.status }, page: 0 })
                      }
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </form>

              <div className="summary">
                <h2>
                  {results.total} {results.total === 1 ? "application" : "applications"}
                </h2>
                {results.distribution.length > 0 && (
                  <details className="interests">
                    <summary>Interests</summary>
                    <ul>
                      {results.distribution.map((row) => (
                        <li key={row.interest}>
                          <span>{row.interest}</span>
                          <span className="bar" style={{ "--w": row.count / max } as React.CSSProperties} />
                          <span className="n">{row.count}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="hint">Applicants may choose several. Counts reflect the filters above.</p>
                  </details>
                )}
              </div>

              {results.items.length ? (
                <ul className="list">
                  <li className="list-head" aria-hidden="true">
                    <span>Applicant</span>
                    <span>Based in</span>
                    <span>Role</span>
                    <span>Status</span>
                    <span>Received</span>
                  </li>
                  {results.items.map((a) => (
                    <li key={a.id}>
                      <button className="applicant" onClick={() => run({ action: "detail", id: a.id })}>
                        <span className="name">
                          <strong>{a.fullName}</strong>
                          <span className="muted">{a.email}</span>
                        </span>
                        <span className="place">
                          {a.city}, {a.country}
                        </span>
                        <span className="role">{a.role}</span>
                        <span className="state">
                          <StatusPill status={a.status} />
                        </span>
                        <span className="date" title={stamp.format(new Date(a.created_at))}>
                          {ago(a.created_at)}
                        </span>
                        <Chevron />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="empty">
                  <Orbit />
                  {total === 0 && !active ? (
                    <>
                      <h2>No applications yet</h2>
                      <p className="muted">New applications appear here as soon as they’re stored.</p>
                    </>
                  ) : (
                    <>
                      <h2>No matches</h2>
                      <p className="muted">No application matches these filters.</p>
                      <button
                        className="link"
                        onClick={() => run({ action: "list", filters: empty, page: 0 })}
                      >
                        Show all applications
                      </button>
                    </>
                  )}
                </div>
              )}

              {results.total > PAGE && (
                <nav className="pager" aria-label="Pages">
                  <button
                    className="button button-secondary small"
                    disabled={!page}
                    onClick={() => run({ action: "list", filters, page: page - 1 })}
                  >
                    Previous
                  </button>
                  <span className="muted">
                    {page * PAGE + 1}–{Math.min(results.total, (page + 1) * PAGE)} of {results.total}
                  </span>
                  <button
                    className="button button-secondary small"
                    disabled={results.total <= (page + 1) * PAGE}
                    onClick={() => run({ action: "list", filters, page: page + 1 })}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </fieldset>
      </main>
    </div>
  );
}
