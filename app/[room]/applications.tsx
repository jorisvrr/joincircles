"use client";
/** Membership applications: the list, one application, and the decision about it. */
import { use, useEffect, useRef, useState } from "react";
import { Back, Chevron, Orbit } from "@/components/brand";
import { labels, roles, sources, statuses, industries, display, type Field } from "@/lib/application";
import { BATCH, PAGE, empty, type Command, type Detail, type Filters, type Results } from "@/lib/review";
import { problems } from "@/lib/problems";
import { placeName } from "@/lib/places";
import type { Invited } from "@/lib/server/staff";
import { Invitation, LinkBox } from "./invitation";
import { Banner, Cohort, RoomContext, ago, at as stamped, errors, on, type Message } from "./kit";
import { Refusal, codeOf, send as call } from "./send";

type Status = (typeof statuses)[number];
const selects = {
  industry: { label: "Industry", list: industries },
  role: { label: "Role", list: roles },
  source: { label: "Source", list: sources },
} as const;
const groups: { title: string; fields: Field[] }[] = [
  { title: "Profile", fields: ["role", "industries", "city", "region", "country", "travel"] },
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

function Names({ list }: { list: string[] }) {
  return list.map((name, i) => (
    <span key={name}>
      {i > 0 && ", "}
      <code>{name}</code>
    </span>
  ));
}

const names = { confirmation: "Confirmation", acceptance: "Acceptance" } as const;
type Email = Detail["emails"][number];
/** What happened to an email, and whether sending it (again) makes sense. */
function delivery(email?: Email): { text: string; tone?: "ok" | "error"; again?: string } {
  if (!email) return { text: "Not sent", again: "Send now" };
  const at = stamped(email.updated_at);
  switch (email.state) {
    case "sending":
      return Date.now() - new Date(email.updated_at).getTime() > 120_000
        ? { text: "Not sent", again: "Send now" }
        : { text: "Sending now" };
    case "sent":
      return { text: "Sent " + at, again: "Send again" };
    case "delivered":
      return { text: "Delivered " + at, tone: "ok", again: "Send again" };
    case "delayed":
      return { text: "Delayed. Their mail server hasn’t accepted it yet.", again: "Send again" };
    case "failed":
      return { text: "Couldn’t be sent " + at, tone: "error", again: "Send now" };
    case "bounced":
      return { text: "Not delivered. The address refused it.", tone: "error" };
    case "complained":
      return { text: "Marked as spam, so nothing more is sent.", tone: "error" };
  }
}
/** The applicant's emails. Sending one again takes a second press, because it reaches a real person. */
function Emails({ detail, off, resend }: { detail: Detail; off: boolean; resend: (kind: keyof typeof names) => void }) {
  const [asking, setAsking] = useState<string>();
  const kinds = (["confirmation", "acceptance"] as const).filter(
    (kind) => kind === "confirmation" || detail.app.status === "Approved" || detail.emails.some((e) => e.kind === kind),
  );
  return (
    <section className="emails">
      <h2 className="eyebrow">Emails to the applicant</h2>
      <ul>
        {kinds.map((kind) => {
          const { text, tone, again } = delivery(detail.emails.find((e) => e.kind === kind));
          const possible = again && !off && (kind !== "acceptance" || detail.app.status === "Approved");
          return (
            <li key={kind}>
              <strong>{names[kind]}</strong>
              <span className="muted" data-tone={tone}>
                {text}
              </span>
              {possible && (
                <button
                  className="link"
                  onBlur={() => setAsking(undefined)}
                  onClick={() => {
                    if (again === "Send again" && asking !== kind) return setAsking(kind);
                    setAsking(undefined);
                    resend(kind);
                  }}
                >
                  {asking === kind ? "Confirm: send again" : again}
                  <span className="sr-only"> ({names[kind].toLowerCase()} email)</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {off && <p className="hint">Emails are off until their settings are in Vercel.</p>}
    </section>
  );
}

type Save = { status: Status; note: string; access: "later" | "now" | "silent"; cohort: string };
const outcomes = {
  now: ["Approve and invite now", "Emails them a personal link: they confirm their address and are in at once."],
  later: ["Approve, access later", "Sends the acceptance email. Invite them when you’re ready."],
  silent: ["Approve without an email", "Records the decision only."],
} as const;
function Review({
  detail,
  launch,
  off,
  staff,
  save,
}: {
  detail: Detail;
  launch: string;
  off: boolean;
  /** Whether this person may also give access to the platform. */
  staff: boolean;
  save: (review: Save) => void;
}) {
  const { app } = detail;
  const [status, setStatus] = useState<Status>(app.status);
  const [access, setAccess] = useState<Save["access"]>("later");
  const approving = status === "Approved" && app.status !== "Approved";
  const before = detail.emails.find((e) => e.kind === "acceptance");
  const sends = approving && access === "later" && !off && (!before || before.state === "failed");
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save({ status, note: String(f.get("note")).trim(), access, cohort: String(f.get("cohort") ?? "").trim() });
      }}
    >
      <h2>Private review</h2>
      <label className="control">
        <span>Review status</span>
        <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {approving && (
        <fieldset className="choose">
          <legend className="sr-only">What approving does</legend>
          {(Object.keys(outcomes) as Save["access"][])
            .filter((id) => id !== "now" || staff)
            .map((id) => (
              <label className="option" key={id}>
                <input type="radio" name="access" value={id} checked={access === id} onChange={() => setAccess(id)} />
                <span>
                  {outcomes[id][0]}
                  <span className="muted">{outcomes[id][1]}</span>
                </span>
              </label>
            ))}
        </fieldset>
      )}
      {approving && access === "now" && <Cohort />}
      <label className="control">
        <span>Private note</span>
        <textarea name="note" maxLength={3000} rows={3} placeholder="Factual and limited to the decision" />
      </label>
      <button className="button button-primary button-block">
        {approving && access === "now" ? "Approve and invite" : sends ? "Approve and send email" : "Save review"}
      </button>
      <p className="hint" aria-live="polite">
        {!approving
          ? "Saving sends nothing to the applicant and creates no account."
          : access === "now"
            ? off
              ? "Emails are off, so you get the link to send yourself."
              : "The applicant can join straight away."
            : access === "silent"
              ? "Nothing is sent and no account is created."
              : sends
                ? `Saves the approval, then emails the applicant that access opens ${launch}. No account is created yet.`
                : off
                  ? "Emails are off, so nothing is sent. No account is created."
                  : "The acceptance email went out before and isn’t sent twice. No account is created."}
      </p>
    </form>
  );
}
const accepted: Record<string, { text: string; ok: boolean }> = {
  sent: { text: "Approved. The acceptance email has been sent.", ok: true },
  failed: { text: "Approved, but the acceptance email couldn’t go out. Send it again under Emails.", ok: false },
  already: { text: "Approved. The acceptance email went out before and wasn’t sent again.", ok: true },
  off: { text: "Approved. Emails are off, so nothing was sent.", ok: true },
};

/** Whether the form, emails, backups and checks work, and what they still wait for. */
function State({ results }: { results: Results }) {
  const { waiting, mail, health } = results;
  return (
    <>
      <p className="intake" data-tone={waiting.length ? undefined : "ok"}>
        {waiting.length ? (
          <>
            The application form is <strong>closed</strong>. Still to set in Vercel: <Names list={waiting} />.
          </>
        ) : (
          <>
            The application form is <strong>open</strong>.
          </>
        )}
      </p>
      {mail.length > 0 && (
        <p className="intake">
          Emails are <strong>off</strong>. Still to set in Vercel: <Names list={mail} />.
        </p>
      )}
      {health.gaps.length > 0 ? (
        <p className="intake">
          Backups and checks are <strong>off</strong>. Still to set in Vercel: <Names list={health.gaps} />.
        </p>
      ) : (
        health.backup && (
          <p className="intake" data-tone={health.problems.includes("backup") ? undefined : "ok"}>
            Last backup <strong>{stamped(health.backup)}</strong>.
          </p>
        )
      )}
      {health.problems.map((problem) => (
        <p className="intake" data-tone="error" key={problem}>
          <strong>{problems[problem].title}.</strong> {problems[problem].text}
        </p>
      ))}
    </>
  );
}
/** The day the site deletes an application by itself: three days before it is 12 months old. */
function deletion(created: string) {
  const at = new Date(created);
  at.setFullYear(at.getFullYear() + 1);
  at.setDate(at.getDate() - 3);
  return on(at.toISOString());
}

export default function Applications({ staff, about }: { staff: boolean; about?: string }) {
  const { leave, working } = use(RoomContext);
  const [results, setResults] = useState<Results>();
  const [detail, setDetail] = useState<Detail>();
  const [filters, setFilters] = useState<Filters>(empty);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<Message>();
  const [confirming, setConfirming] = useState(false);
  /** A code just made by approving, to show once. */
  const [made, setMade] = useState<Invited>();
  const listScroll = useRef(0);
  const app = detail?.app;

  async function run(command: Command) {
    setMessage(undefined);
    setBusy(true);
    working(1);
    try {
      const response = await call(command);
      let scroll: number | null = 0;
      switch (command.action) {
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
          setMade(undefined);
          if (!detail) listScroll.current = window.scrollY;
          setDetail(await response.json());
          setConfirming(false);
          break;
        case "resend":
          setDetail(await (await call({ action: "detail", id: command.id })).json());
          setMessage({ text: names[command.kind] + " email sent.", ok: true });
          scroll = null;
          break;
        case "review": {
          const { acceptance, invited } = (await response.json()) as {
            acceptance?: string;
            invited?: Invited | "failed";
          };
          setDetail(await (await call({ action: "detail", id: command.id })).json());
          setMade(typeof invited === "object" ? invited : undefined);
          setMessage(
            invited === "failed"
              ? { text: "Approved, but the invitation couldn’t be made. Try again under Access.", ok: false }
              : invited
                ? { text: "Approved and invited.", ok: true }
                : (accepted[acceptance ?? ""] ?? { text: "Review saved.", ok: true }),
          );
          scroll = acceptance || invited ? 0 : null;
          break;
        }
        default: {
          const back = command.action === "list" && !!detail;
          const list = command.action === "list" ? command : { action: "list" as const, filters, page: 0 };
          const res = command.action === "list" ? response : await call(list);
          setResults(await res.json());
          setDetail(undefined);
          setFilters(list.filters);
          setPage(list.page);
          if (command.action === "delete") setMessage({ text: "Application deleted.", ok: true });
          if (back) scroll = listScroll.current;
        }
      }
      if (scroll !== null) requestAnimationFrame(() => window.scrollTo(0, scroll));
    } catch (error) {
      const status = codeOf(error);
      if (status === 401) return leave();
      setMessage({
        text:
          (error instanceof Refusal && error.message) ||
          errors[status] ||
          "Review service unavailable. Please try again.",
        ok: false,
      });
      /* The attempt changed the email's state, so show that too. */
      if (command.action === "resend" && status === 502)
        await call({ action: "detail", id: command.id })
          .then(async (r) => setDetail(await r.json()))
          .catch(() => {});
    } finally {
      setBusy(false);
      working(-1);
    }
  }
  useEffect(() => {
    void run({ action: "list", filters: empty, page: 0 }).then(() => {
      if (about) void run({ action: "detail", id: about });
    });
  }, []);

  const alert = <Banner message={message} />;
  if (!results)
    return message ? (
      alert
    ) : (
      <p className="waiting">
        <span className="spinner" role="status" aria-label="Loading" />
      </p>
    );

  const total = Object.values(results.counts).reduce((a, b) => a + (b ?? 0), 0);
  const active = Object.entries(filters).some(([k, v]) => k !== "status" && v);
  const batches = Math.ceil(results.total / BATCH);
  const max = Math.max(1, ...results.distribution.map((r) => r.count));

  return (
    <div aria-busy={busy}>
      {alert}
      <fieldset disabled={busy}>
        {app && detail ? (
          <article className="detail">
            <button className="link back" onClick={() => run({ action: "list", filters, page })}>
              <Back /> Applications
            </button>
            <header className="who">
              <div>
                <h1>{app.fullName}</h1>
                <p className="muted">
                  {placeName(app)} · Received {stamped(app.created_at)}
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
                        if (!value && ["referral", "comments", "region"].includes(k)) return null;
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
                      <dd>Acknowledged {stamped(app.acknowledged_at)}</dd>
                    </div>
                    <div>
                      <dt>News by email</dt>
                      <dd>{app.marketing ? "Opted in" : "No"}</dd>
                    </div>
                    <div>
                      <dt>Automatic deletion</dt>
                      <dd>{deletion(app.created_at)}</dd>
                    </div>
                  </dl>
                </section>
              </div>
              <aside className="panel">
                <Review
                  key={app.version}
                  detail={detail}
                  launch={results.launch}
                  off={results.mail.length > 0}
                  staff={staff}
                  save={(review) => {
                    if (review.status !== app.status || review.note)
                      void run({ action: "review", id: app.id, version: app.version, ...review });
                    else setMessage({ text: "Enter a note or change the status.", ok: false });
                  }}
                />
                {staff && app.status === "Approved" ? (
                  <Invitation key={app.id + (made?.link ?? "")} app={app.id} made={made} />
                ) : (
                  made && <LinkBox made={made} />
                )}
                <Emails
                  detail={detail}
                  off={results.mail.length > 0}
                  resend={(kind) => run({ action: "resend", id: app.id, kind })}
                />
                <section className="history">
                  <h2 className="eyebrow">History</h2>
                  {detail.history.length ? (
                    <ol>
                      {detail.history.map((h) => (
                        <li key={h.id}>
                          <strong>{h.previous === h.status ? "Note" : h.previous + " → " + h.status}</strong>
                          <span className="muted">
                            {stamped(h.created_at)} · Reviewer {h.reviewer.slice(0, 8)}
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
                        Type DELETE to permanently erase this application and all review notes. This can’t be undone.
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
            <State results={results} />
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
                    onClick={() => run({ action: "list", filters: { ...empty, status: filters.status }, page: 0 })}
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
                        {a.undelivered && <span className="undelivered">Email not delivered</span>}
                      </span>
                      <span className="place">{placeName(a)}</span>
                      <span className="role">{a.role}</span>
                      <span className="state">
                        <StatusPill status={a.status} />
                      </span>
                      <span className="date" title={stamped(a.created_at)}>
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
                    <button className="link" onClick={() => run({ action: "list", filters: empty, page: 0 })}>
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
    </div>
  );
}
