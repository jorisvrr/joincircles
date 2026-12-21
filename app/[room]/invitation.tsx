"use client";
/** One person's invitation: the code and link after making them, and the card on an approved application. */
import { useCallback, useEffect, useState } from "react";
import type { Invited } from "@/lib/server/staff";
import { Banner, Cohort, at, emailLabel, memberLabel, membership, useRunner } from "./kit";

const sent: Record<Invited["sent"], (email: string) => string> = {
  sent: (email) => `The invitation was emailed to ${email}.`,
  already: (email) => `The invitation was emailed to ${email}.`,
  failed: (email) => `The email to ${email} couldn’t go out. Send the link yourself, or make a new code later.`,
  off: () => "Emails are off, so nothing was sent. Send the link yourself.",
  no: (email) => `Nothing was emailed. Send the link to ${email} yourself.`,
};

/** The only time a code can be read: the database keeps just a keyed hash of it. */
export function Code({ made }: { made: Invited }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="link-box" role="status">
      <p>
        <strong>{sent[made.sent](made.email)}</strong> The code works once, until {at(made.expires)}, and isn’t shown again.
      </p>
      <dl>
        <div>
          <dt>Code</dt>
          <dd className="mono">{made.code}</dd>
        </div>
        <div>
          <dt>Link</dt>
          <dd className="mono">{made.link}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="button button-secondary small"
        onClick={() =>
          navigator.clipboard.writeText(made.link).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}

type Account = {
  member: string;
  number: number;
  status: string;
  handle: string | null;
  created_at: string;
  cohort: string;
  email: string | null;
  code: { created_at: string; expires_at: string; used_at: string | null; revoked_at: string | null; locked: boolean } | null;
} | null;

/** What the last code is worth, in words. */
export function codeState(code: { expires_at: string | null; used_at: string | null; locked: boolean; withdrawn: boolean }) {
  if (!code.expires_at) return { text: "No code yet", works: false };
  if (code.used_at) return { text: "Code used " + at(code.used_at), works: false };
  if (code.withdrawn) return { text: "Withdrawn", works: false };
  if (code.locked) return { text: "Locked after five wrong tries", works: false };
  if (new Date(code.expires_at) < new Date()) return { text: "Expired " + at(code.expires_at), works: false };
  return { text: "Works until " + at(code.expires_at), works: true };
}

/** On an approved application: invite, make a new code, or withdraw it. */
export function Invitation({ app, made: first }: { app: string; made?: Invited }) {
  const { busy, message, run } = useRunner();
  const [account, setAccount] = useState<Account>();
  const [made, setMade] = useState(first);
  const load = useCallback(async () => {
    const data = await run<{ account: Account }>({ action: "account", id: app });
    if (data) setAccount(data.account);
  }, [app, run]);
  useEffect(() => {
    void load();
  }, [load]);

  if (account === undefined)
    return (
      <section className="card">
        <h2>Access</h2>
        {message ? <Banner message={message} /> : <p className="muted">Loading…</p>}
      </section>
    );
  if (!account)
    return (
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const result = await run<Invited>({ action: "invite", id: app, cohort: String(f.get("cohort")), send: !!f.get("send") });
          if (result) {
            setMade(result);
            await load();
          }
        }}
      >
        <h2>Access</h2>
        <Banner message={message} />
        <p className="muted">Approved, without access yet. Inviting makes an account they open themselves with a code.</p>
        <Cohort />
        <label className="option">
          <input type="checkbox" name="send" defaultChecked />
          <span>Email the invitation</span>
        </label>
        <button className="button button-primary button-block" disabled={busy}>
          Invite now
        </button>
      </form>
    );
  const code = account.code;
  const state = code && codeState({ ...code, withdrawn: !!code.revoked_at });
  return (
    <section className="card" aria-busy={busy}>
      <h2>Access</h2>
      <Banner message={message} />
      <p>
        Member {membership(account.number)} · <strong>{memberLabel[account.status]}</strong>
        {account.cohort && " · " + account.cohort}
      </p>
      {account.status === "invited" && state && (
        <p className="muted">
          {state.text}.{account.email && ` Email: ${emailLabel[account.email].toLowerCase()}.`}
        </p>
      )}
      {made && <Code key={made.code} made={made} />}
      {account.status === "invited" && (
        <Renew
          member={account.member}
          works={!!state?.works}
          busy={busy}
          run={run}
          changed={async (next) => {
            setMade(next);
            await load();
          }}
        />
      )}
    </section>
  );
}

/** A new code, sent or not, or none at all. Any earlier code stops working either way. */
export function Renew({
  member,
  works,
  busy,
  run,
  changed,
}: {
  member: string;
  works: boolean;
  busy: boolean;
  run: ReturnType<typeof useRunner>["run"];
  changed: (made?: Invited) => Promise<void>;
}) {
  const renew = async (send: boolean) => {
    if (works && !confirm("Make a new code? The current one stops working.")) return;
    const made = await run<Invited>({ action: "reissue", member, send });
    if (made) await changed(made);
  };
  return (
    <div className="buttons">
      <button type="button" className="button button-secondary small" disabled={busy} onClick={() => renew(true)}>
        Email a new code
      </button>
      <button type="button" className="link" disabled={busy} onClick={() => renew(false)}>
        Only make a code
      </button>
      {works && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={async () => {
            if (!confirm("Withdraw this code? It stops working straight away.")) return;
            if (await run({ action: "withdraw-code", member }, "The code was withdrawn.")) await changed();
          }}
        >
          Withdraw
        </button>
      )}
    </div>
  );
}
