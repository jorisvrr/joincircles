"use client";
/** Members: their status, group and role, and what staff did about them. Never what they write to each other. */
import { useCallback, useEffect, useState } from "react";
import { Back, Chevron } from "@/components/brand";
import { memberStatuses, staffRoles } from "@/lib/review";
import type { Invited } from "@/lib/server/staff";
import { Banner, Cohort, Empty, Pager, Pill, Tabs, at, emailLabel, memberLabel, membership, on, stepLabel, useRunner } from "./kit";
import { Code, Renew, codeState } from "./invitation";
import { signins, staffActions } from "./words";

type Row = {
  id: string;
  number: number;
  full_name: string;
  handle: string | null;
  email: string;
  status: string;
  designation: string;
  role: string | null;
  cohort: string;
  is_test: boolean;
  onboarding_step: string;
  last_seen_at: string | null;
  joined_at: string | null;
  invited_at: string | null;
  verified: boolean;
};
type Mark = { at: string; by: string | null; note: string } | null;
type Opened = {
  member: Row & { last_sign_in_at: string | null; status_changed_at: string };
  profile: { full_name: string; handle: string | null; headline: string; city: string; country: string };
  codes: { id: string; created_at: string; expires_at: string; used_at: string | null; revoked_at: string | null; attempts: number }[];
  emails: { kind: string; state: string; updated_at: string }[];
  history: { action: string; note: string; created_at: string }[];
  reports: number;
  marks: { verified: Mark; designation: Mark };
};
type Query = {
  search: string;
  status: "" | (typeof memberStatuses)[number];
  page: number;
  designation: "" | "member" | "founder" | "affiliate";
  verified: "" | "yes" | "no";
};
const blank: Query = { search: "", status: "", page: 0, designation: "", verified: "" };
const designationLabel: Record<string, string> = { founder: "Founder", affiliate: "Affiliate", member: "Member" };

const roleLabel: Record<string, string> = { founder: "Founder", admin: "Admin", moderator: "Moderator", concierge: "Concierge" };
const mailLabel: Record<string, string> = {
  access: "Invitation",
  welcome: "Welcome",
  password: "New password",
  security: "Security",
  announcement: "Announcement",
  updates: "Updates",
};

export function Members({ about, founder }: { about?: string; founder: boolean }) {
  const { busy, message, setMessage, run } = useRunner();
  const [query, setQuery] = useState<Query>(blank);
  const [list, setList] = useState<{ items: Row[]; total: number }>();
  const [open, setOpen] = useState<Opened>();
  const load = useCallback(
    async (q: Query) => {
      setQuery(q);
      const data = await run<{ items: Row[]; total: number }>({ action: "members", ...q });
      if (data) setList(data);
    },
    [run],
  );
  const show = useCallback(
    async (id: string) => {
      const data = await run<Opened>({ action: "member", member: id });
      if (data) setOpen(data);
    },
    [run],
  );
  useEffect(() => {
    if (about) void show(about);
    void load(blank);
  }, [about, load, show]);

  if (open)
    return (
      <Member
        key={open.member.id}
        open={open}
        founder={founder}
        busy={busy}
        banner={<Banner message={message} />}
        run={run}
        reload={() => show(open.member.id)}
        back={() => {
          setOpen(undefined);
          setMessage(undefined);
          void load(query);
        }}
      />
    );
  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Members</h1>
      </div>
      <Banner message={message} />
      <Tabs
        label="Status"
        value={query.status}
        options={[["", "All"], ...memberStatuses.map((s) => [s, memberLabel[s]] as const)]}
        onChange={(status) => load({ ...query, status, page: 0 })}
      />
      <form
        className="filters one"
        onSubmit={(e) => {
          e.preventDefault();
          void load({ ...query, search: String(new FormData(e.currentTarget).get("search")).trim(), page: 0 });
        }}
      >
        <input
          type="search"
          name="search"
          aria-label="Name, username, email or group"
          placeholder="Name, username, email or group"
          maxLength={120}
          defaultValue={query.search}
        />
        <div className="filter-actions">
          <button className="button button-primary small">Search</button>
        </div>
      </form>
      <div className="filters one">
        <label className="control">
          <span>Role</span>
          <select value={query.designation} onChange={(e) => load({ ...query, designation: e.target.value as Query["designation"], page: 0 })}>
            <option value="">All roles</option>
            <option value="founder">Founder</option>
            <option value="affiliate">Affiliate</option>
            <option value="member">Member</option>
          </select>
        </label>
        <label className="control">
          <span>Verification</span>
          <select value={query.verified} onChange={(e) => load({ ...query, verified: e.target.value as Query["verified"], page: 0 })}>
            <option value="">Everyone</option>
            <option value="yes">Verified</option>
            <option value="no">Not verified</option>
          </select>
        </label>
      </div>
      {list?.items.length ? (
        <ul className="list">
          {list.items.map((m) => (
            <li key={m.id}>
              <button className="record" onClick={() => show(m.id)}>
                <span className="name">
                  <strong>{m.full_name || "No name yet"}</strong>
                  <span className="muted">{m.handle ? "@" + m.handle : m.email}</span>
                </span>
                <span className="muted">
                  {[
                    m.designation !== "member" && designationLabel[m.designation],
                    m.verified && "Verified",
                    m.role && roleLabel[m.role],
                    m.cohort,
                    m.is_test && "Test account",
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </span>
                <span>
                  <Pill tone={m.status}>{memberLabel[m.status]}</Pill>
                </span>
                <span className="muted">
                  {m.status === "onboarding"
                    ? "At “" + (stepLabel[m.onboarding_step] ?? m.onboarding_step) + "”"
                    : m.last_seen_at
                      ? "Here " + on(m.last_seen_at)
                      : m.joined_at
                        ? "Joined " + on(m.joined_at)
                        : "Invited " + on(m.invited_at)}
                </span>
                <Chevron />
              </button>
            </li>
          ))}
        </ul>
      ) : list ? (
        query.search || query.status || query.designation || query.verified ? (
          <Empty title="No matches" text="Nobody fits this search." />
        ) : (
          <Empty title="No members yet" text="Invite approved applicants under Invitations." />
        )
      ) : null}
      <Pager page={query.page} more={!!list && list.total > (query.page + 1) * 50} turn={(page) => load({ ...query, page })} />
    </div>
  );
}

function Member({
  open,
  founder,
  busy,
  banner,
  run,
  reload,
  back,
}: {
  open: Opened;
  founder: boolean;
  busy: boolean;
  banner: React.ReactNode;
  run: ReturnType<typeof useRunner>["run"];
  reload: () => Promise<void>;
  back: () => void;
}) {
  const [made, setMade] = useState<Invited>();
  const m = open.member;
  const [last] = open.codes;
  const state = last && codeState({ ...last, locked: last.attempts >= 5, withdrawn: !!last.revoked_at });
  return (
    <article className="detail" aria-busy={busy}>
      <button className="link back" onClick={back}>
        <Back /> Members
      </button>
      {banner}
      <header className="who">
        <div>
          <h1>{open.profile.full_name || "No name yet"}</h1>
          <p className="muted">
            {open.profile.handle ? "@" + open.profile.handle + " · " : ""}Member {membership(m.number)} · {m.email}
          </p>
        </div>
        <Pill tone={m.status}>{memberLabel[m.status]}</Pill>
      </header>
      <div className="columns">
        <div className="answers">
          <section>
            <h2 className="eyebrow">Membership</h2>
            <dl>
              <div>
                <dt>Shown as</dt>
                <dd>
                  {designationLabel[m.designation] ?? "Member"}
                  {open.marks.designation && (
                    <span className="muted"> · set {at(open.marks.designation.at)}{open.marks.designation.by ? " by " + open.marks.designation.by : ""}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Verified</dt>
                <dd>
                  {open.marks.verified ? (
                    <>
                      Yes
                      <span className="muted"> · {at(open.marks.verified.at)}{open.marks.verified.by ? " by " + open.marks.verified.by : ""}</span>
                    </>
                  ) : (
                    "No"
                  )}
                </dd>
              </div>
              <div>
                <dt>Staff role</dt>
                <dd>{m.role ? roleLabel[m.role] : "None"}</dd>
              </div>
              <div>
                <dt>Group</dt>
                <dd>{m.cohort || "—"}</dd>
              </div>
              <div>
                <dt>Invited</dt>
                <dd>{at(m.invited_at)}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>
                  {m.joined_at
                    ? at(m.joined_at)
                    : m.status === "onboarding"
                      ? `Setting up, now at “${stepLabel[m.onboarding_step] ?? m.onboarding_step}”`
                      : "—"}
                </dd>
              </div>
              <div>
                <dt>Last sign-in</dt>
                <dd>{at(m.last_sign_in_at)}</dd>
              </div>
              <div>
                <dt>Based in</dt>
                <dd>{[open.profile.city, open.profile.country].filter(Boolean).join(", ") || "—"}</dd>
              </div>
              <div>
                <dt>Reports about them</dt>
                <dd>{open.reports}</dd>
              </div>
            </dl>
          </section>
          {m.status === "invited" && state && (
            <section>
              <h2 className="eyebrow">Invitation</h2>
              <div className="card">
                <p>{state.text}.</p>
                {made && <Code key={made.code} made={made} />}
                <Renew
                  member={m.id}
                  works={state.works}
                  busy={busy}
                  run={run}
                  changed={async (next) => {
                    setMade(next);
                    await reload();
                  }}
                />
              </div>
            </section>
          )}
          {open.emails.length > 0 && (
            <section>
              <h2 className="eyebrow">Emails</h2>
              <ul className="trail">
                {open.emails.map((e, i) => (
                  <li key={i}>
                    <strong>{mailLabel[e.kind] ?? e.kind}</strong>
                    <span className="muted">
                      {emailLabel[e.state]} · {at(e.updated_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="panel still">
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (await run({ action: "describe-member", member: m.id, cohort: String(f.get("cohort")), test: !!f.get("test") }, "Saved."))
                await reload();
            }}
          >
            <h2>Group</h2>
            <Cohort value={m.cohort} />
            <label className="option">
              <input type="checkbox" name="test" defaultChecked={m.is_test} />
              <span>
                Test account
                <span className="muted">Left out of the figures</span>
              </span>
            </label>
            <button className="button button-secondary button-block" disabled={busy}>
              Save
            </button>
          </form>
          {founder && ["onboarding", "active", "suspended"].includes(m.status) && (
            <Recognition m={m} marks={open.marks} busy={busy} run={run} reload={reload} />
          )}
          {m.designation === "founder" ? (
            <p className="muted">The founder’s membership and role can’t be changed here.</p>
          ) : (
            <>
              {founder && m.status === "active" && (
                <form
                  className="card"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const role = String(new FormData(e.currentTarget).get("role")) as "" | (typeof staffRoles)[number];
                    if (role === (m.role ?? "")) return;
                    if (role === "admin" && !confirm("Make this person an admin? They can then manage members, invitations and settings.")) return;
                    if (await run({ action: "member-role", member: m.id, role }, "Role changed.")) await reload();
                  }}
                >
                  <h2>Role</h2>
                  <label className="control">
                    <span>What they help with</span>
                    <select name="role" defaultValue={m.role ?? ""}>
                      <option value="">Member, no staff role</option>
                      {staffRoles.map((r) => (
                        <option key={r} value={r}>
                          {roleLabel[r]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="button button-secondary button-block" disabled={busy}>
                    Save role
                  </button>
                  <p className="hint">They need an authenticator app to open this room. Only you can change roles.</p>
                </form>
              )}
              {m.status !== "revoked" && (
                <form
                  className="card"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const change = f.get("change") as "suspend" | "reinstate" | "revoke";
                    if (change === "revoke" && !confirm("End this membership? They’re signed out and can’t sign in again.")) return;
                    if (await run({ action: "member-status", member: m.id, change, note: String(f.get("note")) }, "Membership updated."))
                      await reload();
                  }}
                >
                  <h2>Change access</h2>
                  <label className="control">
                    <span>Change</span>
                    <select name="change" required defaultValue="">
                      <option value="" disabled>
                        Choose…
                      </option>
                      {m.status === "active" && <option value="suspend">Suspend</option>}
                      {m.status === "suspended" && <option value="reinstate">Reinstate</option>}
                      <option value="revoke">End membership</option>
                    </select>
                  </label>
                  <label className="control">
                    <span>Note for the record</span>
                    <textarea name="note" rows={3} maxLength={2000} required placeholder="Factual and brief" />
                  </label>
                  <button className="button button-primary button-block" disabled={busy}>
                    Save
                  </button>
                  <p className="hint">A suspended member only sees that their membership is paused. Both take effect straight away.</p>
                </form>
              )}
            </>
          )}
          <section className="history">
            <h2 className="eyebrow">History</h2>
            {open.history.length ? (
              <ol>
                {open.history.map((h, n) => (
                  <li key={n}>
                    <strong>{staffActions[h.action] ?? signins[h.action] ?? h.action}</strong>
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

/**
 * Verification and the Affiliate role: only the founder sees this. Neither gives any access; an
 * Affiliate is a member presented as an official partner. Every change asks first and is recorded.
 */
function Recognition({
  m,
  marks,
  busy,
  run,
  reload,
}: {
  m: Row;
  marks: Opened["marks"];
  busy: boolean;
  run: ReturnType<typeof useRunner>["run"];
  reload: () => Promise<void>;
}) {
  const name = m.full_name || "this member";
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const verified = m.designation === "founder" ? !!marks.verified : f.get("verified") === "on";
        const designation = String(f.get("designation") ?? m.designation) as "member" | "affiliate";
        const note = String(f.get("note") ?? "").trim();
        const changes: string[] = [];
        if (verified !== !!marks.verified) changes.push(verified ? "verify " + name : "withdraw " + name + "’s verification");
        if (m.designation !== "founder" && designation !== m.designation)
          changes.push(designation === "affiliate" ? "make " + name + " an Affiliate" : "return " + name + " to Member");
        if (!changes.length) return;
        if (!confirm("Do you want to " + changes.join(" and ") + "? Members see the change straight away.")) return;
        let done = true;
        if (verified !== !!marks.verified) done = !!(await run({ action: "member-verified", member: m.id, verified, note }, "Saved."));
        if (done && m.designation !== "founder" && designation !== m.designation)
          done = !!(await run({ action: "member-designation", member: m.id, designation, note }, "Saved."));
        await reload();
      }}
    >
      <h2>Recognition</h2>
      <label className="option">
        <input type="checkbox" name="verified" defaultChecked={!!marks.verified} disabled={m.designation === "founder"} />
        <span>
          Verified
          <span className="muted">A blue mark beside their name: Circles has confirmed who they are</span>
        </span>
      </label>
      {m.designation === "founder" ? (
        <p className="hint">The founder is always verified.</p>
      ) : (
        <label className="control">
          <span>Shown as</span>
          <select name="designation" defaultValue={m.designation}>
            <option value="member">Member</option>
            <option value="affiliate">Affiliate: an official partner or representative</option>
          </select>
        </label>
      )}
      <label className="control">
        <span>Reason, for the record (optional)</span>
        <textarea name="note" rows={2} maxLength={500} placeholder="Only the team sees this" />
      </label>
      <button className="button button-secondary button-block" disabled={busy}>
        Save
      </button>
      <p className="hint">Neither gives any access to this room or to other members’ information. Only you can change them.</p>
    </form>
  );
}
