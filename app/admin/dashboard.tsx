"use client";
import { useEffect, useState } from "react";
import { Orbit } from "@/components/brand";
import {
  labels,
  keys,
  roles,
  sources,
  statuses,
  industries,
  display,
} from "@/lib/application";
import {
  empty,
  type Command,
  type Detail,
  type Filters,
  type Results,
} from "@/lib/review";

const date = (v: string) => new Date(v).toLocaleString("en-GB");
const options = {
  status: statuses,
  industry: industries,
  role: roles,
  source: sources,
};
const errors: Record<number, string> = {
  400: "Check the form and try again.",
  401: "Sign in with an authorised account.",
  403: "Access denied.",
  409: "This record changed. Reopen it before making changes.",
  413: "This request is too large.",
  429: "Please wait 15 minutes before trying again.",
};
export default function Dashboard() {
  const [results, setResults] = useState<Results>();
  const [detail, setDetail] = useState<Detail>();
  const [filters, setFilters] = useState<Filters>(empty);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const app = detail?.app;
  function reset() {
    setResults(undefined);
    setDetail(undefined);
    setFilters(empty);
    setPage(0);
  }
  async function run(command: Command, initial = false) {
    setMessage("");
    setBusy(true);
    try {
      async function call(input: Command) {
        const res = await fetch("/api/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          cache: "no-store",
        });
        if (!res.ok) throw res.status;
        return res;
      }
      const response = await call(command);
      switch (command.action) {
        case "logout":
          reset();
          break;
        case "export": {
          const url = URL.createObjectURL(await response.blob());
          const a = document.createElement("a");
          a.href = url;
          a.download = "applications-" + (command.batch + 1) + ".csv";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          break;
        }
        case "detail":
          setDetail(await response.json());
          break;
        case "review":
          setDetail(
            await (await call({ action: "detail", id: command.id })).json(),
          );
          break;
        default: {
          const list =
            command.action === "list"
              ? command
              : { action: "list" as const, filters, page: 0 };
          const res = command.action === "list" ? response : await call(list);
          setResults(await res.json());
          setDetail(undefined);
          setFilters(list.filters);
          setPage(list.page);
        }
      }
      if (command.action !== "export") window.scrollTo(0, 0);
    } catch (status) {
      if (status === 401 || status === 403) reset();
      if (!initial || status !== 401)
        setMessage(
          errors[Number(status)] ||
            "Review service unavailable. Please try again.",
        );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run({ action: "list", filters: empty, page: 0 }, true);
  }, []);
  return (
    <main className="admin">
      <header>
        <Orbit />
        <h1>Membership review</h1>
        {results && (
          <button disabled={busy} onClick={() => run({ action: "logout" })}>
            Sign out
          </button>
        )}
      </header>
      {message && <p role="alert">{message}</p>}
      {!results ? (
        <form
          method="post"
          className="login"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run({
              action: "login",
              email: String(f.get("email")),
              password: String(f.get("password")),
            });
          }}
        >
          <label>
            Email
            <input type="email" autoComplete="username" name="email" required />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              name="password"
              required
            />
          </label>
          <button className="primary" disabled={busy}>
            Sign in
          </button>
        </form>
      ) : (
        <fieldset disabled={busy}>
          {app && detail ? (
            <article>
              <button onClick={() => run({ action: "list", filters, page })}>
                ‹ Back to applications
              </button>
              <h2>{app.fullName}</h2>
              <p>
                {app.status} · {date(app.created_at)}
              </p>
              <dl>
                {keys.map((k) => (
                  <div key={k}>
                    <dt>{labels[k]}</dt>
                    <dd>{display(app[k]) || "—"}</dd>
                  </div>
                ))}
                <div>
                  <dt>Record</dt>
                  <dd>
                    {app.id} · Form v{app.form_version}
                  </dd>
                </div>
                <div>
                  <dt>Notice {app.notice_version}</dt>
                  <dd>
                    Read {date(app.acknowledged_at)} · Marketing{" "}
                    {app.marketing ? "yes" : "no"}
                  </dd>
                </div>
              </dl>
              <h2>Private review</h2>
              <form
                key={app.version}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const status = f.get("status") as typeof app.status,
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
                <label>
                  Review status
                  <select name="status" defaultValue={app.status}>
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Private note
                  <textarea name="note" maxLength={3000} rows={3} />
                </label>
                <button className="primary">Save review</button>
              </form>
              {detail.history.map((h) => (
                <section key={h.id}>
                  <strong>
                    {h.previous} → {h.status}
                  </strong>
                  <p>
                    {date(h.created_at)} · {h.reviewer}
                  </p>
                  <p>{h.note}</p>
                </section>
              ))}
              <details>
                <summary>Delete application</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run({
                      action: "delete",
                      id: app.id,
                      version: app.version,
                      confirm: "DELETE",
                    });
                  }}
                >
                  <label>
                    Type DELETE to permanently erase this application and all
                    review notes.
                    <input pattern="DELETE" required autoComplete="off" />
                  </label>
                  <button>Delete permanently</button>
                </form>
              </details>
            </article>
          ) : (
            <>
              <form
                className="filters"
                key={JSON.stringify(filters)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(
                    new FormData(e.currentTarget),
                  ) as Filters;
                  void run({ action: "list", filters: data, page: 0 });
                }}
              >
                <input
                  aria-label="Name or email"
                  placeholder="Name or email"
                  name="search"
                  defaultValue={filters.search}
                  maxLength={254}
                />
                <input
                  aria-label="City or country"
                  placeholder="City or country"
                  name="location"
                  defaultValue={filters.location}
                  maxLength={100}
                />
                {Object.entries(options).map(([field, list]) => (
                  <select
                    aria-label={field}
                    key={field}
                    name={field}
                    defaultValue={filters[field as keyof Filters]}
                  >
                    <option value="">Any {field}</option>
                    {list.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ))}
                <button className="primary">Filter</button>
                <button
                  type="button"
                  onClick={() => {
                    setFilters(empty);
                    void run({ action: "list", filters: empty, page: 0 });
                    document
                      .querySelector<HTMLFormElement>(".filters")
                      ?.reset();
                  }}
                >
                  Clear filters
                </button>
              </form>
              <header>
                <h2>{results.total} applications</h2>
                <div>
                  {Array.from(
                    { length: Math.ceil(results.total / 150) },
                    (_, batch) => (
                      <button
                        key={batch}
                        onClick={() =>
                          run({ action: "export", filters, batch })
                        }
                      >
                        Export CSV
                        {results.total > 150
                          ? " " +
                            (batch * 150 + 1) +
                            "–" +
                            Math.min(results.total, (batch + 1) * 150)
                          : ""}
                      </button>
                    ),
                  )}
                </div>
              </header>
              <details>
                <summary>Interests</summary>
                {results.distribution.map((row) => (
                  <p key={row.interest}>
                    {row.interest} · {row.count}
                  </p>
                ))}
              </details>
              {results.items.map((a) => (
                <button
                  className="applicant"
                  key={a.id}
                  onClick={() => run({ action: "detail", id: a.id })}
                >
                  <span>
                    <strong>{a.fullName}</strong>
                    <br />
                    {a.email}
                  </span>
                  <span>
                    {a.city}, {a.country}
                    <br />
                    {a.role}
                  </span>
                  <span>
                    {a.status}
                    <br />
                    {date(a.created_at)}
                  </span>
                </button>
              ))}
              <header>
                <button
                  disabled={!page}
                  onClick={() =>
                    run({ action: "list", filters, page: page - 1 })
                  }
                >
                  Previous
                </button>
                <span>Page {page + 1}</span>
                <button
                  disabled={results.total <= (page + 1) * 25}
                  onClick={() =>
                    run({ action: "list", filters, page: page + 1 })
                  }
                >
                  Next
                </button>
              </header>
            </>
          )}
        </fieldset>
      )}
    </main>
  );
}
