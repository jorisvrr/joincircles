"use client";
/**
 * The platform half of the founder dashboard: membership, the concierge queue, moderation and
 * aggregate figures. Every command goes to /api/admin, which verifies the Supabase identity and
 * calls an admin.* function that checks the staff role and writes the audit log. There is no view
 * of members' messages here: staff see a message only as the excerpt copied into a report.
 */
import { useCallback, useEffect, useState } from "react";
import { Back, Chevron, Orbit } from "@/components/brand";
import { conciergeCategories, conciergeStatus, gatheringCategories, gatheringVisibility, reportReasons } from "@/lib/platform";
import { conciergeStatuses, memberStatuses, reportStatuses, type Command } from "@/lib/review";

export type Section = "members" | "concierge" | "community" | "overview";
export const sections: { id: Section; label: string; roles: string[] }[] = [
  { id: "members", label: "Members", roles: ["founder", "admin"] },
  { id: "concierge", label: "Concierge", roles: ["founder", "admin", "concierge"] },
  { id: "community", label: "Community", roles: ["founder", "admin", "moderator"] },
  { id: "overview", label: "Overview", roles: ["founder", "admin", "moderator", "concierge"] },
];

const fallback: Record<number, string> = {
  400: "Check the form and try again.",
  401: "Your session ended. Sign in again.",
  403: "Your role doesn't allow this.",
  404: "This record no longer exists.",
  409: "This changed in the meantime. Reload and try again.",
  429: "Too many attempts. Wait a few minutes.",
  503: "The service is unavailable. Try again.",
};
type Reply<T> = { status: number; data?: T; error?: string };
async function send<T>(command: Command): Promise<Reply<T>> {
  try {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
      cache: "no-store",
    });
    const data = await res.json().catch(() => undefined);
    if (!res.ok) return { status: res.status, error: data?.error ?? fallback[res.status] ?? fallback[503] };
    return { status: 200, data };
  } catch {
    return { status: 0, error: "No connection. Try again." };
  }
}

type Message = { tone: "ok" | "error"; text: string } | undefined;
function useRunner(onSignedOut: () => void) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const run = useCallback(
    /** `keep` leaves the last message up: for the reload that follows a change. */
    async <T,>(command: Command, ok?: string, keep = false): Promise<T | undefined> => {
      setBusy(true);
      if (!keep) setMessage(undefined);
      const reply = await send<T>(command);
      setBusy(false);
      if (reply.status === 401) onSignedOut();
      if (reply.error) {
        setMessage({ tone: "error", text: reply.error });
        return undefined;
      }
      if (ok) setMessage({ tone: "ok", text: ok });
      return (reply.data ?? {}) as T;
    },
    [onSignedOut],
  );
  return { busy, message, setMessage, run };
}
function Banner({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className="banner" role={message.tone === "ok" ? "status" : "alert"} data-tone={message.tone}>
      {message.text}
    </p>
  );
}

const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Amsterdam",
});
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" });
const at = (value?: string | null) => (value ? stamp.format(new Date(value)) : "—");
const on = (value?: string | null) => (value ? day.format(new Date(value)) : "—");

const memberLabel: Record<string, string> = {
  invited: "Invited",
  onboarding: "Setting up",
  active: "Active",
  suspended: "Suspended",
  revoked: "Revoked",
};
const reportLabel: Record<string, string> = { open: "Open", reviewing: "Reviewing", actioned: "Actioned", dismissed: "Dismissed" };
const conciergeLabel: Record<string, string> = { ...conciergeStatus, awaiting_member: "Awaiting member" };
function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className="pill" data-tone={tone}>
      {children}
    </span>
  );
}

/* ───────────────────────── Invitation (inside an application) ───────────────────────── */

type InvitationState = {
  member: string;
  number: number;
  status: string;
  invited_at?: string;
  expires_at?: string;
  accepted_at?: string;
  revoked_at?: string;
} | null;

/** Shown on an approved application: invite, renew or revoke. The link appears once. */
export function Invitation({ app, onSignedOut }: { app: string; onSignedOut: () => void }) {
  const { busy, message, run } = useRunner(onSignedOut);
  const [state, setState] = useState<InvitationState>();
  const [link, setLink] = useState<{ link: string; expires: string; email: string }>();
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => {
    const data = await run<{ invitation: InvitationState }>({ action: "invitation", id: app }, undefined, true);
    if (data) setState(data.invitation);
  }, [app, run]);
  useEffect(() => {
    void load();
  }, [load]);

  const open =
    state && state.status === "invited" && state.invited_at && !state.accepted_at && !state.revoked_at &&
    new Date(state.expires_at ?? 0) > new Date();
  return (
    <section className="card invitation" aria-busy={busy}>
      <h2>Membership</h2>
      <Banner message={message} />
      {state === undefined ? (
        <p className="muted">Loading…</p>
      ) : state && state.status !== "invited" ? (
        <p>
          Member {String(state.number).padStart(6, "0")} · <strong>{memberLabel[state.status]}</strong>. Manage them in Members.
        </p>
      ) : (
        <>
          <p className="muted">
            {open
              ? `Invited ${at(state!.invited_at)}. The link works until ${at(state!.expires_at)}.`
              : state?.revoked_at
                ? "The last invitation was withdrawn."
                : state?.invited_at
                  ? "The last invitation expired."
                  : "Approved. Invite them when you're ready: approval alone creates no account."}
          </p>
          {link && (
            <div className="link-box">
              <p>
                Send this link to <strong>{link.email}</strong> yourself. It is shown once, works once, and closes{" "}
                {at(link.expires)}. Opening it emails them a sign-in link to confirm the address.
              </p>
              <code className="mono">{link.link}</code>
              <button
                type="button"
                className="button button-secondary small"
                onClick={async () => {
                  await navigator.clipboard.writeText(link.link).catch(() => undefined);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              className="button button-primary small"
              disabled={busy}
              onClick={async () => {
                const made = await run<{ link: string; expires: string; email: string }>(
                  { action: "invite", id: app },
                  open ? "A new link was made. The earlier one no longer works." : "Invitation ready.",
                );
                if (made) {
                  setLink(made);
                  setCopied(false);
                  await load();
                }
              }}
            >
              {open ? "Make a new link" : "Invite to Circles"}
            </button>
            {open && (
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={async () => {
                  if (!confirm("Withdraw this invitation? The link stops working.")) return;
                  if (await run({ action: "revoke-invitation", member: state!.member }, "Invitation withdrawn.")) {
                    setLink(undefined);
                    await load();
                  }
                }}
              >
                Withdraw
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/* ───────────────────────── Sections ───────────────────────── */

export function Platform({ section, onSignedOut }: { section: Section; onSignedOut: () => void }) {
  if (section === "members") return <Members onSignedOut={onSignedOut} />;
  if (section === "concierge") return <Concierge onSignedOut={onSignedOut} />;
  if (section === "community") return <Community onSignedOut={onSignedOut} />;
  return <Overview onSignedOut={onSignedOut} />;
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <Orbit />
      <h2>{title}</h2>
      <p className="muted">{text}</p>
    </div>
  );
}

/* Members */

type MemberRow = {
  id: string;
  number: number;
  full_name: string;
  handle: string | null;
  email: string;
  status: string;
  designation: string;
  joined_at: string | null;
  invited_at: string | null;
};
type MemberRecord = {
  member: MemberRow & { last_sign_in_at: string | null; activated_at: string | null; status_changed_at: string };
  profile: { full_name: string; handle: string | null; headline: string; city: string; country: string };
  invitations: { id: string; created_at: string; expires_at: string; accepted_at: string | null; revoked_at: string | null }[];
  history: { action: string; note: string; created_at: string }[];
  reports: number;
};

function Members({ onSignedOut }: { onSignedOut: () => void }) {
  const { busy, message, run } = useRunner(onSignedOut);
  const [query, setQuery] = useState({ search: "", status: "" as "" | (typeof memberStatuses)[number], page: 0 });
  const [list, setList] = useState<{ items: MemberRow[]; total: number }>();
  const [open, setOpen] = useState<MemberRecord>();
  const load = useCallback(
    async (q = query) => {
      const data = await run<{ items: MemberRow[]; total: number }>({ action: "members", ...q }, undefined, true);
      if (data) setList(data);
    },
    [query, run],
  );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const show = async (id: string) => {
    const data = await run<MemberRecord>({ action: "member", member: id }, undefined, true);
    if (data) setOpen(data);
  };

  if (open) {
    const m = open.member;
    const founder = m.designation === "founder";
    return (
      <article className="detail" aria-busy={busy}>
        <button className="link back" onClick={() => setOpen(undefined)}>
          <Back /> Members
        </button>
        <Banner message={message} />
        <header className="who">
          <div>
            <h1>{open.profile.full_name || "Unnamed"}</h1>
            <p className="muted">
              {open.profile.handle ? "@" + open.profile.handle + " · " : ""}Member {String(m.number).padStart(6, "0")} ·{" "}
              {m.email}
            </p>
          </div>
          <Pill tone={m.status}>{founder ? "Founder" : memberLabel[m.status]}</Pill>
        </header>
        <div className="columns">
          <div className="answers">
            <section>
              <h2 className="eyebrow">Membership</h2>
              <dl>
                <div><dt>Invited</dt><dd>{at(m.invited_at)}</dd></div>
                <div><dt>Activated</dt><dd>{at(m.activated_at)}</dd></div>
                <div><dt>Joined</dt><dd>{at(m.joined_at)}</dd></div>
                <div><dt>Last sign-in</dt><dd>{at(m.last_sign_in_at)}</dd></div>
                <div><dt>Reports about them</dt><dd>{open.reports}</dd></div>
                <div><dt>Based in</dt><dd>{[open.profile.city, open.profile.country].filter(Boolean).join(", ") || "—"}</dd></div>
              </dl>
            </section>
            {open.invitations.length > 0 && (
              <section>
                <h2 className="eyebrow">Invitations</h2>
                <ol className="timeline">
                  {open.invitations.map((i) => (
                    <li key={i.id}>
                      <strong>{i.accepted_at ? "Accepted" : i.revoked_at ? "Withdrawn" : new Date(i.expires_at) < new Date() ? "Expired" : "Open"}</strong>
                      <span className="muted">Made {at(i.created_at)} · closes {at(i.expires_at)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
          <aside className="panel">
            {founder ? (
              <p className="muted">The founder's membership can't be changed here.</p>
            ) : (
              <form
                className="card"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const change = f.get("change") as "suspend" | "reinstate" | "revoke";
                  if (change === "revoke" && !confirm("Revoke this membership? They won't be able to sign in again.")) return;
                  const done = await run({ action: "member-status", member: m.id, change, note: String(f.get("note")) }, "Membership updated.");
                  if (done) await show(m.id);
                }}
              >
                <h2>Change membership</h2>
                <label className="control">
                  <span>Change</span>
                  <select name="change" required defaultValue="">
                    <option value="" disabled>Choose…</option>
                    {m.status === "active" && <option value="suspend">Suspend</option>}
                    {m.status === "suspended" && <option value="reinstate">Reinstate</option>}
                    {m.status !== "revoked" && <option value="revoke">Revoke</option>}
                  </select>
                </label>
                <label className="control">
                  <span>Note for the record</span>
                  <textarea name="note" rows={3} maxLength={2000} required placeholder="Factual and brief" />
                </label>
                <button className="button button-primary button-block" disabled={busy || m.status === "revoked"}>
                  Save
                </button>
                <p className="hint">
                  Suspended members see a paused screen. Revoked members are signed out and can't sign in again.
                </p>
              </form>
            )}
            <section className="history">
              <h2 className="eyebrow">History</h2>
              {open.history.length ? (
                <ol>
                  {open.history.map((h, n) => (
                    <li key={n}>
                      <strong>{h.action}</strong>
                      <span className="muted">{at(h.created_at)}</span>
                      {h.note && <p>{h.note}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No staff actions yet.</p>
              )}
            </section>
          </aside>
        </div>
      </article>
    );
  }

  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Members</h1>
      </div>
      <Banner message={message} />
      <div className="tabs" role="group" aria-label="Status">
        {(["", ...memberStatuses] as const).map((s) => (
          <button
            key={s || "all"}
            aria-pressed={query.status === s}
            onClick={() => {
              const next = { ...query, status: s, page: 0 };
              setQuery(next);
              void load(next);
            }}
          >
            {s ? memberLabel[s] : "All"}
          </button>
        ))}
      </div>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const next = { ...query, search: String(new FormData(e.currentTarget).get("search")), page: 0 };
          setQuery(next);
          void load(next);
        }}
      >
        <input type="search" name="search" aria-label="Name, @handle or email" placeholder="Name, @handle or email" maxLength={120} defaultValue={query.search} />
        <div className="filter-actions">
          <button className="button button-primary small">Search</button>
        </div>
      </form>
      {list && list.items.length ? (
        <ul className="list">
          {list.items.map((m) => (
            <li key={m.id}>
              <button className="record" onClick={() => show(m.id)}>
                <span className="name">
                  <strong>{m.full_name || "Unnamed"}</strong>
                  <span className="muted">{m.handle ? "@" + m.handle : m.email}</span>
                </span>
                <span className="muted mono">{String(m.number).padStart(6, "0")}</span>
                <span>
                  <Pill tone={m.status}>{m.designation === "founder" ? "Founder" : memberLabel[m.status]}</Pill>
                </span>
                <span className="muted">{m.joined_at ? "Joined " + on(m.joined_at) : m.invited_at ? "Invited " + on(m.invited_at) : ""}</span>
                <Chevron />
              </button>
            </li>
          ))}
        </ul>
      ) : list ? (
        <Empty title="No members here" text="Invite approved applicants from Applications." />
      ) : null}
      {list && list.total > 50 && (
        <nav className="pager" aria-label="Pages">
          <button
            className="button button-secondary small"
            disabled={!query.page}
            onClick={() => {
              const next = { ...query, page: query.page - 1 };
              setQuery(next);
              void load(next);
            }}
          >
            Previous
          </button>
          <button
            className="button button-secondary small"
            disabled={list.total <= (query.page + 1) * 50}
            onClick={() => {
              const next = { ...query, page: query.page + 1 };
              setQuery(next);
              void load(next);
            }}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}

/* Concierge */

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
function amsterdam(local: string) {
  if (!local) return "";
  const guess = new Date(local + ":00Z");
  const offset =
    new Date(guess.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" })).getTime() -
    new Date(guess.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(guess.getTime() - offset).toISOString();
}

function Concierge({ onSignedOut }: { onSignedOut: () => void }) {
  const { busy, message, run } = useRunner(onSignedOut);
  const [status, setStatus] = useState<"" | (typeof conciergeStatuses)[number]>("");
  const [list, setList] = useState<RequestRow[]>();
  const [open, setOpen] = useState<RequestRecord>();
  const load = useCallback(
    async (s = status) => {
      const data = await run<{ items: RequestRow[] }>({ action: "concierge", status: s }, undefined, true);
      if (data) setList(data.items);
    },
    [status, run],
  );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const show = async (id: string) => {
    const data = await run<RequestRecord>({ action: "concierge-request", request: id }, undefined, true);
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
                    <p className="hint">Accepting adds it to the member's Plans. Nothing is booked or paid through Circles.</p>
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

/* Community: reports and gatherings */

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

function Community({ onSignedOut }: { onSignedOut: () => void }) {
  const { busy, message, run } = useRunner(onSignedOut);
  const [status, setStatus] = useState<"" | (typeof reportStatuses)[number]>("open");
  const [reports, setReports] = useState<ReportRow[]>();
  const [gatherings, setGatherings] = useState<GatheringRow[]>();
  const load = useCallback(
    async (s = status) => {
      const [r, g] = [
        await run<{ items: ReportRow[] }>({ action: "reports", status: s }, undefined, true),
        await run<{ items: GatheringRow[] }>({ action: "gatherings", upcoming: true }, undefined, true),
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
                  <div className="actions">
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

/* Overview: aggregate figures and the audit log */

type Figures = {
  members: Record<string, number>;
  joined_by_week: { week: string; count: number }[];
  open_invitations: number;
  open_reports: number;
  concierge: Record<string, number>;
  upcoming_gatherings: number;
  posts_7d: number;
  messages_7d: number;
  connections: number;
};
type HistoryRow = { action: string; note: string; created_at: string; actor_name: string; target_name: string | null; target_kind: string };

function Overview({ onSignedOut }: { onSignedOut: () => void }) {
  const { busy, message, run } = useRunner(onSignedOut);
  const [figures, setFigures] = useState<Figures>();
  const [history, setHistory] = useState<HistoryRow[]>();
  useEffect(() => {
    void (async () => {
      const f = await run<Figures>({ action: "overview" });
      if (f) setFigures(f);
      const h = await send<{ items: HistoryRow[] }>({ action: "history", page: 0 });
      if (h.data) setHistory(h.data.items);
    })();
  }, [run]);
  const sum = (o?: Record<string, number>) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
  const openConcierge = figures ? sum(figures.concierge) - (figures.concierge.completed ?? 0) - (figures.concierge.cancelled ?? 0) : 0;
  const max = Math.max(1, ...(figures?.joined_by_week ?? []).map((w) => w.count));
  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Overview</h1>
      </div>
      <Banner message={message} />
      {figures && (
        <>
          <dl className="stats">
            <div><dt>Active members</dt><dd>{figures.members.active ?? 0}</dd></div>
            <div><dt>Setting up</dt><dd>{figures.members.onboarding ?? 0}</dd></div>
            <div><dt>Open invitations</dt><dd>{figures.open_invitations}</dd></div>
            <div><dt>Suspended</dt><dd>{figures.members.suspended ?? 0}</dd></div>
            <div><dt>Open reports</dt><dd>{figures.open_reports}</dd></div>
            <div><dt>Open concierge requests</dt><dd>{openConcierge}</dd></div>
            <div><dt>Upcoming gatherings</dt><dd>{figures.upcoming_gatherings}</dd></div>
            <div><dt>Connections</dt><dd>{figures.connections}</dd></div>
            <div><dt>Posts, last 7 days</dt><dd>{figures.posts_7d}</dd></div>
            <div><dt>Messages, last 7 days</dt><dd>{figures.messages_7d}</dd></div>
          </dl>
          <p className="hint">Counts only. Message figures are totals; no one's conversations are visible here.</p>
          {figures.joined_by_week.length > 0 && (
            <section className="weeks">
              <h2>Joined per week</h2>
              <ul>
                {figures.joined_by_week.map((w) => (
                  <li key={w.week}>
                    <span>Week of {on(w.week)}</span>
                    <span className="bar" style={{ "--w": w.count / max } as React.CSSProperties} />
                    <span className="n">{w.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <div className="heading">
        <h2>Staff actions</h2>
      </div>
      {history && history.length ? (
        <ol className="timeline audit">
          {history.map((h, i) => (
            <li key={i}>
              <strong>{h.action}</strong>
              <span className="muted">
                {h.actor_name}
                {h.target_name ? " → " + h.target_name : ""} · {at(h.created_at)}
              </span>
              {h.note && <p>{h.note}</p>}
            </li>
          ))}
        </ol>
      ) : history ? (
        <p className="muted">No staff actions yet.</p>
      ) : (
        <p className="muted">Only the founder and admins see the audit log.</p>
      )}
    </div>
  );
}
