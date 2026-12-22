"use client";
/**
 * One person's invitation: the link after making it, the card on an approved application, and the
 * code of an account invited before links existed (those still work until they run out).
 */
import { useCallback, useEffect, useState } from "react";
import type { Coded, Invited } from "@/lib/server/staff";
import { linkDays } from "@/lib/invite-link";

export type LinkDays = (typeof linkDays)[number];
import { Banner, Cohort, Pill, at, emailLabel, memberLabel, membership, on, useRunner } from "./kit";

/* ── Links ── */

const linkSent: Record<Invited["sent"], (email: string) => string> = {
  sent: (email) => `The invitation was emailed to ${email}.`,
  already: (email) => `The invitation was emailed to ${email}.`,
  failed: (email) => `The email to ${email} couldn’t go out. Copy the link and send it yourself.`,
  off: () => "Emails are off, so nothing was sent. Copy the link and send it yourself.",
  no: () => "The link is ready.",
};

/**
 * Copies a link that is still being made. Safari only lets a page write to the clipboard during the
 * click itself, so the clipboard is handed the promise at once; other browsers take the text after.
 */
export async function copySoon(link: Promise<string | undefined>) {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const blob = link.then((l) => {
        if (!l) throw new Error("No link");
        return new Blob([l], { type: "text/plain" });
      });
      blob.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return true;
    }
  } catch {
    /* Falls through to plain text. */
  }
  try {
    const l = await link;
    if (!l) return false;
    await navigator.clipboard.writeText(l);
    return true;
  } catch {
    return false;
  }
}

/** The only time a link can be read: the database keeps just a keyed hash of it. */
export function LinkBox({ made, copied: first = false }: { made: Invited; copied?: boolean }) {
  const [copied, setCopied] = useState(first);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  return (
    <div className="link-box" role="status">
      <p>
        <strong>{linkSent[made.sent](made.email ?? "")}</strong>{" "}
        {copied && made.sent === "no" ? "It’s on your clipboard. " : ""}
        It works once, until {at(made.expires)}, and isn’t shown again.
        {!made.email && " Whoever confirms an email address with it first becomes the member."}
      </p>
      <code className="mono">{made.link}</code>
      <div className="buttons">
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
        {canShare && (
          <button
            type="button"
            className="link"
            onClick={() => navigator.share({ title: "You’re invited to Circles", url: made.link }).catch(() => {})}
          >
            Share…
          </button>
        )}
      </div>
    </div>
  );
}

/** How long a new link works. The setting in Platform is the default. */
export function Days({ value }: { value?: number }) {
  const fallback = linkDays.includes((value ?? 7) as LinkDays) ? (value ?? 7) : 7;
  return (
    <label className="control">
      <span>Works for</span>
      <select name="days" defaultValue={String(fallback)} key={fallback}>
        {linkDays.map((d) => (
          <option key={d} value={d}>
            {d === 1 ? "1 day" : `${d} days`}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "Email the invitation" decides what the button does: send it, or make the link and copy it. */
export function Delivery({ send, onChange }: { send: boolean; onChange: (send: boolean) => void }) {
  return (
    <label className="option">
      <input type="checkbox" name="send" checked={send} onChange={(e) => onChange(e.target.checked)} />
      <span>
        Email the invitation
        <span className="muted">{send ? "They get a personal email with the link." : "You get the link to send yourself, on any app."}</span>
      </span>
    </label>
  );
}

export const linkState: Record<string, string> = { pending: "Pending", redeemed: "Redeemed", expired: "Expired", revoked: "Revoked" };
export const linkTone: Record<string, string> = { pending: "invited", redeemed: "active", expired: "expired", revoked: "revoked" };

export type Link = {
  id: string;
  state: "pending" | "redeemed" | "expired" | "revoked";
  delivery: "email" | "link";
  email_state: string | null;
  email: string | null;
  created_at: string;
  link_made_at: string;
  expires_at: string;
  revoked_at: string | null;
  redeemed_at: string | null;
};

/** New link, new email, or withdraw: for any invitation nobody has used yet. */
export function LinkActions({
  link,
  busy,
  run,
  changed,
}: {
  link: Pick<Link, "id" | "state" | "email">;
  busy: boolean;
  run: ReturnType<typeof useRunner>["run"];
  changed: (made?: Invited, copied?: boolean) => Promise<void>;
}) {
  if (link.state === "redeemed") return null;
  const open = link.state === "pending";
  const renew = async (send: boolean) => {
    if (open && !confirm("Make a new link? The current one stops working straight away.")) return;
    let made: Invited | undefined;
    /* For as long as the setting in Platform says. */
    const ready = run<Invited>({ action: "renew-invitation", invitation: link.id, send }).then(
      (m) => (made = m)?.link,
    );
    const copied = send ? false : await copySoon(ready);
    await ready;
    if (made) await changed(made, copied);
  };
  return (
    <div className="buttons">
      <button type="button" className="button button-secondary small" disabled={busy} onClick={() => renew(false)}>
        {open ? "New link" : "Make a new link"}
      </button>
      {link.email && (
        <button type="button" className="link" disabled={busy} onClick={() => renew(true)}>
          {open ? "Email again" : "Email a new link"}
        </button>
      )}
      {open && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={async () => {
            if (!confirm("Withdraw this invitation? The link stops working straight away.")) return;
            if (await run({ action: "revoke-invitation", invitation: link.id }, "The invitation was withdrawn.")) await changed();
          }}
        >
          Withdraw
        </button>
      )}
    </div>
  );
}

/** One line about where an invitation stands. */
export function linkLine(l: Link) {
  if (l.state === "redeemed") return "Redeemed " + at(l.redeemed_at);
  if (l.state === "revoked") return "Withdrawn " + at(l.revoked_at);
  if (l.state === "expired") return "Expired " + at(l.expires_at);
  return "Works until " + at(l.expires_at);
}
export function deliveryLine(l: Pick<Link, "delivery" | "email_state">) {
  if (l.delivery === "link") return "Link sent yourself";
  return "Emailed" + (l.email_state ? ": " + (emailLabel[l.email_state] ?? l.email_state).toLowerCase() : "");
}

/* ── On an approved application ── */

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

/** Invite with a link, see where that link stands, or (for an account made with a code) the code. */
export function Invitation({ app, made: first }: { app: string; made?: Invited }) {
  const { busy, message, run } = useRunner();
  const [account, setAccount] = useState<Account>();
  const [link, setLink] = useState<Link | null>();
  const [made, setMade] = useState(first);
  const [copied, setCopied] = useState(false);
  const [coded, setCoded] = useState<Coded>();
  const [send, setSend] = useState(true);
  const load = useCallback(async () => {
    const [a, l] = await Promise.all([
      run<{ account: Account }>({ action: "account", id: app }),
      run<{ invitation: Link | null }>({ action: "invitation-for", id: app }),
    ]);
    if (a) setAccount(a.account);
    if (l) setLink(l.invitation);
  }, [app, run]);
  useEffect(() => {
    void load();
  }, [load]);

  if (account === undefined || link === undefined)
    return (
      <section className="card">
        <h2>Access</h2>
        {message ? <Banner message={message} /> : <p className="muted">Loading…</p>}
      </section>
    );

  if (account) {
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
        {link?.state === "redeemed" && <p className="muted">Joined with an invitation link on {on(link.redeemed_at)}.</p>}
        {account.status === "invited" && state && (
          <p className="muted">
            {state.text}.{account.email && ` Email: ${emailLabel[account.email].toLowerCase()}.`}
          </p>
        )}
        {coded && <Code key={coded.code} made={coded} />}
        {account.status === "invited" && (
          <Renew
            member={account.member}
            works={!!state?.works}
            busy={busy}
            run={run}
            changed={async (next) => {
              setCoded(next);
              await load();
            }}
          />
        )}
      </section>
    );
  }

  const changed = async (next?: Invited, wasCopied = false) => {
    setMade(next);
    setCopied(wasCopied);
    await load();
  };
  return (
    <section className="card" aria-busy={busy}>
      <h2>Access</h2>
      <Banner message={message} />
      {made && <LinkBox key={made.link} made={made} copied={copied} />}
      {link && link.state !== "redeemed" && (
        <>
          <p>
            <Pill tone={linkTone[link.state]}>{linkState[link.state]}</Pill> {linkLine(link)}
          </p>
          <p className="muted">
            {deliveryLine(link)} · made {at(link.link_made_at)}
          </p>
        </>
      )}
      {link?.state === "pending" ? (
        <LinkActions link={link} busy={busy} run={run} changed={changed} />
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            let result: Invited | undefined;
            const ready = run<Invited>({
              action: "invite",
              id: app,
              cohort: String(f.get("cohort")),
              send,
              days: Number(f.get("days")) as LinkDays,
            }).then((r) => (result = r)?.link);
            const wasCopied = send ? false : await copySoon(ready);
            await ready;
            if (result) await changed(result, wasCopied);
          }}
        >
          <p className="muted">
            Approved, without access yet. The invitation is a personal link that only {link?.email ?? "their address"} can accept: they confirm it
            with a code and are in at once.
          </p>
          <Cohort />
          <Days />
          <Delivery send={send} onChange={setSend} />
          <button className="button button-primary button-block" disabled={busy}>
            {send ? "Send invitation" : "Create & copy link"}
          </button>
        </form>
      )}
    </section>
  );
}

/* ── Codes, for accounts invited before links ── */

const codeSent: Record<Coded["sent"], (email: string) => string> = {
  sent: (email) => `The invitation was emailed to ${email}.`,
  already: (email) => `The invitation was emailed to ${email}.`,
  failed: (email) => `The email to ${email} couldn’t go out. Send the link yourself, or make a new code later.`,
  off: () => "Emails are off, so nothing was sent. Send the link yourself.",
  no: (email) => `Nothing was emailed. Send the link to ${email} yourself.`,
};

/** The only time a code can be read: the database keeps just a keyed hash of it. */
export function Code({ made }: { made: Coded }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="link-box" role="status">
      <p>
        <strong>{codeSent[made.sent](made.email)}</strong> The code works once, until {at(made.expires)}, and isn’t shown again.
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

/** What the last code is worth, in words. */
export function codeState(code: { expires_at: string | null; used_at: string | null; locked: boolean; withdrawn: boolean }) {
  if (!code.expires_at) return { text: "No code yet", works: false };
  if (code.used_at) return { text: "Code used " + at(code.used_at), works: false };
  if (code.withdrawn) return { text: "Withdrawn", works: false };
  if (code.locked) return { text: "Locked after five wrong tries", works: false };
  if (new Date(code.expires_at) < new Date()) return { text: "Expired " + at(code.expires_at), works: false };
  return { text: "Works until " + at(code.expires_at), works: true };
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
  changed: (made?: Coded) => Promise<void>;
}) {
  const renew = async (send: boolean) => {
    if (works && !confirm("Make a new code? The current one stops working.")) return;
    const made = await run<Coded>({ action: "reissue", member, send });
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
