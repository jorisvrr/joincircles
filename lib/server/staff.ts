import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { after } from "next/server";
import type postgres from "postgres";
import type { StaffCommand } from "../review";
import { alphabet, CODE, showCode } from "../access-code";
import { access as accessLetter, announcement, invitation as invitationLetter } from "../emails/letters";
import { draft, splitName, type DraftAnswers } from "../profile-draft";
import { serviceClient } from "./supabase";
import { platform } from "./platform";
import { origin } from "./origin";
import { deliver } from "./push";
import { accessHash, db, inviteHash } from "./database";
import { contact, post } from "./mail";
import { mailGaps } from "./config";
import { sendToMember, type Sent } from "./member-mail";
import { health } from "./health";
import { reason } from "./reason";

type Result = { status: number; data?: unknown };
type Sql = postgres.TransactionSql;

/** Errors raised by the admin.* functions are written for people; pass them on with a fitting status. */
class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const statusOf: Record<string, number> = { "42501": 403, P0002: 404, "23505": 409, "22023": 400, P0001: 400 };

/**
 * One transaction as this member of staff. Every admin.* function checks the role itself and writes
 * down what it changed; setting the actor here only says who is asking.
 */
async function asStaff<T>(actor: string, work: (sql: Sql) => Promise<T>): Promise<T> {
  try {
    return (await db().begin(async (sql) => {
      await sql`select set_config('circles.actor',${actor},true)`;
      return work(sql);
    })) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    if (e?.code && statusOf[e.code]) throw new Refused(statusOf[e.code], e.message ?? "");
    throw error;
  }
}

/** The staff role of a verified user, or null. The platform's tables exist only where it is switched on. */
export async function staffRole(actor: string): Promise<string | null> {
  if (!platform()) return null;
  const [row] = await asStaff(actor, (sql) => sql`select admin.whoami() as role`);
  return row.role ?? null;
}
/** Notes that someone on the team opened the review room. */
export async function noteStaffSession(actor: string) {
  await asStaff(actor, (sql) => sql`select admin.log('room.opened',${actor},'member',${actor},'')`);
}

/** Pushes what the last few minutes brought, once the response has gone. */
function pushSoon() {
  after(() => deliver(null).catch(() => console.error("push.unavailable")));
}

/* ── Invitations ── */

/** Ten characters, each picked with equal chance. Only its keyed hash is stored. */
const newCode = () => Array.from({ length: CODE }, () => alphabet[randomInt(alphabet.length)]).join("");
const until = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });

/** A code for an account made before invitation links: these still work until they run out. */
export type Coded = { member: string; email: string; code: string; link: string; expires: string; sent: Sent | "no" };

/** Makes a fresh code for an account that hasn't been opened, and emails it when asked. */
async function sendCode(actor: string, member: string, send: boolean): Promise<Coded> {
  const code = newCode();
  const made = await asStaff(actor, async (sql) => {
    const [{ email }] = await sql`select admin.member_email(${member}) as email`;
    if (!email) throw new Refused(404, "This account no longer exists.");
    const [{ issued }] = await sql`select admin.issue_code(${member},${accessHash(email, code)}) as issued`;
    const [{ s }] = await sql`select admin.settings() as s`;
    const [{ name }] = await sql`select admin.member(${member}) -> 'profile' ->> 'full_name' as name`;
    return { email: email as string, expires: issued.expires_at as string, early: s.beta === true, name: name as string };
  });
  /* After the # it stays in the browser: neither half ends up in a server log. */
  const link = `${await origin()}/app/join#e=${encodeURIComponent(made.email)}&c=${code}`;
  const sent = !send
    ? ("no" as const)
    : await sendToMember(
        member,
        made.email,
        "access",
        accessLetter(
          { fullName: made.name, link, code: showCode(code), until: until.format(new Date(made.expires)), early: made.early },
          { contact: contact() },
        ),
      ).catch(() => "failed" as const);
  return { member, email: made.email, code: showCode(code), link, expires: made.expires, sent };
}

/* ── Invitation links ── */

/** 32 random bytes: the link itself. Only a keyed hash of it is stored, so it is shown once. */
const newToken = () => randomBytes(32).toString("base64url");
type Made = { id: string; name: string; email: string | null; expires_at: string; early: boolean };
export type Invited = { invitation: string; name: string; email: string | null; link: string; expires: string; sent: Sent | "no" };

/** Inviting needs the secret key on this deployment: accepting makes the account with it. */
function ready() {
  if (!platform() || !process.env.SUPABASE_SECRET_KEY) throw new Refused(503, "Invitations aren't set up on this deployment.");
}

/** The link for a token just made, emailed when asked and there is an address to send it to. */
async function deliverLink(actor: string, made: Made, token: string, send: boolean): Promise<Invited> {
  const link = `${await origin()}/invite/${token}`;
  let sent: Invited["sent"] = "no";
  if (send && made.email) {
    if (mailGaps().length) sent = "off";
    else {
      const letter = invitationLetter(
        { fullName: made.name, link, until: until.format(new Date(made.expires_at)), early: made.early },
        { contact: contact() },
      );
      /* One key per link: the same link is never delivered twice, a new link always is. */
      const ok = await post(
        { ...letter, to: made.email, reply: process.env.PRIVACY_EMAIL, tags: { invitation: made.id } },
        "invitation-" + inviteHash(token).slice(0, 24),
      );
      await asStaff(actor, (sql) => sql`select admin.invitation_sent(${made.id},${ok})`);
      sent = ok ? "sent" : "failed";
    }
  }
  return { invitation: made.id, name: made.name, email: made.email, link, expires: made.expires_at, sent };
}

/** Invites someone whose application was approved: the link can only be accepted with their address. */
export async function invite(actor: string, app: string, cohort: string, send: boolean, days?: number) {
  ready();
  const token = newToken();
  const made = await asStaff(actor, async (sql) => {
    /* Refuses first if the application can't become an account; gives only what a profile starts from. */
    const [info] = await sql`select admin.creatable(${app}) as i`;
    const profile = draft((info.i as { answers: DraftAnswers }).answers);
    const [row] = await sql`select admin.make_invitation(${inviteHash(token)},${app},'',null,${cohort},
      ${send ? "email" : "link"},${days ?? null},${sql.json(profile)}) as m`;
    return row.m as Made;
  });
  return deliverLink(actor, made, token, send);
}

/** A link for someone who didn't apply, with or without their name and address. */
async function invitePerson(actor: string, c: { name: string; email: string; cohort: string; send: boolean; days?: number }) {
  ready();
  const token = newToken();
  const email = c.email.trim().toLowerCase();
  const made = await asStaff(actor, async (sql) => {
    const [row] = await sql`select admin.make_invitation(${inviteHash(token)},null,${c.name},${email || null},${c.cohort},
      ${c.send ? "email" : "link"},${c.days ?? null},${sql.json(c.name ? splitName(c.name) : {})}) as m`;
    return row.m as Made;
  });
  return deliverLink(actor, made, token, c.send);
}

/** A new link for an invitation nobody has used. The one before it stops working. */
async function renewLink(actor: string, invitation: string, send: boolean, days?: number) {
  ready();
  const token = newToken();
  const made = await asStaff(actor, async (sql) => {
    const [row] = await sql`select admin.renew_invitation(${invitation},${inviteHash(token)},${days ?? null}) as m`;
    return row.m as Made;
  });
  return deliverLink(actor, made, token, send);
}

/** Emails announcements to members who asked for news, a few at a time so the provider keeps up. */
export async function sendAnnouncements() {
  const rows = await db()`select * from admin.unsent_announcements()`;
  const base = await origin();
  for (const row of rows) {
    const letter = announcement({ title: row.title, body: row.body, link: `${base}/app/announcements/${row.about}` }, { contact: contact() });
    if ((await sendToMember(row.member, row.address, "announcement", letter, row.about)) === "off") return;
    await new Promise((done) => setTimeout(done, 600));
  }
}

/** Runs one command from the review room for a verified user with a one-time code. */
export async function runStaff(actor: string, command: StaffCommand): Promise<Result> {
  if (!platform()) return { status: 503, data: { error: "The member platform isn't switched on here." } };
  try {
    return await run(actor, command);
  } catch (error) {
    if (error instanceof Refused)
      return { status: error.status, data: error.status === 403 && error.message === "Forbidden" ? undefined : { error: error.message } };
    console.error("staff.failed " + command.action + " " + reason(error));
    throw error;
  }
}

async function run(actor: string, c: StaffCommand): Promise<Result> {
  const ok = (data?: unknown): Result => ({ status: 200, data });
  /** One value from one function. */
  const value = (query: (sql: Sql) => Promise<readonly { v?: unknown }[]>) =>
    asStaff(actor, async (sql) => (await query(sql))[0]?.v);
  const rows = (query: (sql: Sql) => Promise<readonly object[]>) => asStaff(actor, async (sql) => [...(await query(sql))]);

  switch (c.action) {
    case "overview":
      return ok(await value((sql) => sql`select admin.overview() as v`));
    case "history":
      return ok({ items: await rows((sql) => sql`select * from admin.history(${c.page})`) });

    case "account":
      return ok({ account: await value((sql) => sql`select admin.account_for(${c.id}) as v`) });
    case "invitations":
      return ok(await value((sql) => sql`select admin.invitations() as v`));
    case "invite":
      return ok(await invite(actor, c.id, c.cohort, c.send, c.days));
    case "invite-person":
      return ok(await invitePerson(actor, c));
    case "invitation-for":
      return ok({ invitation: await value((sql) => sql`select admin.invitation_for(${c.id}) as v`) });
    case "renew-invitation":
      return ok(await renewLink(actor, c.invitation, c.send, c.days));
    case "revoke-invitation":
      await value((sql) => sql`select admin.revoke_invitation(${c.invitation}) as v`);
      return ok();
    case "reissue":
      return ok(await sendCode(actor, c.member, c.send));
    case "withdraw-code":
      await value((sql) => sql`select admin.revoke_code(${c.member}) as v`);
      return ok();

    case "members": {
      const items = (await rows(
        (sql) => sql`select * from admin.members(${c.search}, ${c.status}, ${c.page}, ${c.designation}, ${c.verified})`,
      )) as { total: string }[];
      return ok({ items, total: Number(items[0]?.total ?? 0) });
    }
    case "member": {
      const member = await value((sql) => sql`select admin.member(${c.member}) as v`);
      return member ? ok(member) : { status: 404 };
    }
    case "member-status": {
      const status = await value((sql) => sql`select admin.set_status(${c.member}, ${c.change}, ${c.note}) as v`);
      if (c.change === "revoke") {
        /* Row-level security already shows them nothing; this ends their sessions and keeps them out. */
        const { error } = await serviceClient().auth.admin.updateUserById(c.member, { ban_duration: "876000h" });
        if (error) {
          console.error("auth.ban_failed");
          return ok({ status, warning: "Access has ended, but their sign-in couldn't be blocked. Try Revoke again later." });
        }
      }
      return ok({ status });
    }
    case "describe-member":
      await value((sql) => sql`select admin.describe_member(${c.member}, ${c.cohort}, ${c.test}) as v`);
      return ok();
    case "member-verified":
      await value((sql) => sql`select admin.set_verified(${c.member}, ${c.verified}, ${c.note}) as v`);
      return ok();
    case "member-designation":
      await value((sql) => sql`select admin.set_designation(${c.member}, ${c.designation}, ${c.note}) as v`);
      return ok();
    case "member-role":
      await value((sql) => sql`select admin.set_role(${c.member}, ${c.role}) as v`);
      return ok();

    case "reports":
      return ok({ items: await rows((sql) => sql`select * from admin.reports(${c.status})`) });
    case "resolve-report":
      await value((sql) => sql`select admin.resolve_report(${c.report}, ${c.outcome}, ${c.note}) as v`);
      return ok();
    case "remove-content":
      await value((sql) => sql`select admin.remove_content(${c.report}, ${c.note}) as v`);
      return ok();
    case "gatherings":
      return ok({ items: await rows((sql) => sql`select * from admin.gatherings(${c.upcoming})`) });
    case "cancel-gathering":
      await value((sql) => sql`select admin.cancel_gathering(${c.gathering}, ${c.note}) as v`);
      pushSoon();
      return ok();

    case "concierge":
      return ok({ items: await rows((sql) => sql`select * from admin.concierge(${c.status})`) });
    case "concierge-request": {
      const request = await value((sql) => sql`select admin.concierge_request(${c.request}) as v`);
      return request ? ok(request) : { status: 404 };
    }
    case "concierge-reply":
      await value((sql) => sql`select admin.concierge_reply(${c.request}, ${c.body}) as v`);
      pushSoon();
      return ok();
    case "concierge-status":
      await value((sql) => sql`select admin.concierge_set_status(${c.request}, ${c.status}, ${c.note}) as v`);
      pushSoon();
      return ok();
    case "concierge-propose": {
      const id = await value(
        (sql) => sql`select admin.concierge_propose(${c.request}, ${c.title}, ${c.details},
          ${c.starts || null}, ${c.ends || null}, ${c.location}) as v`,
      );
      pushSoon();
      return ok({ id });
    }
    case "concierge-withdraw":
      await value((sql) => sql`select admin.concierge_withdraw(${c.proposal}) as v`);
      return ok();
    case "concierge-note":
      await value((sql) => sql`select admin.concierge_note(${c.request}, ${c.body}) as v`);
      return ok();

    case "settings":
      /* Through a function that checks the role: admin.settings() itself also serves the server. */
      return ok({
        settings: await asStaff(actor, async (sql) => {
          await sql`select admin.require()`;
          return (await sql`select admin.settings() as v`)[0].v;
        }),
      });
    case "change-setting":
      await value((sql) => sql`select admin.change_setting(${c.setting}, ${sql.json(c.value)}) as v`);
      return ok();
    case "invitation-days":
      await value((sql) => sql`select admin.change_setting('invitation_days', ${sql.json(c.days)}) as v`);
      return ok();

    case "announcements":
      return ok({ items: await rows((sql) => sql`select * from admin.announcements()`) });
    case "announce": {
      const made = await value((sql) => sql`select admin.announce(${c.title}, ${c.body}, ${c.cohort}, ${c.email}) as v`);
      pushSoon();
      if (c.email) after(() => sendAnnouncements().catch((error) => console.error("announcement.failed " + reason(error))));
      return ok(made);
    }
    case "withdraw-announcement":
      await value((sql) => sql`select admin.withdraw_announcement(${c.announcement}) as v`);
      return ok();

    case "feedback": {
      const items = (await rows((sql) => sql`select * from admin.feedback(${c.status}, ${c.kind})`)) as { screenshots: string[] }[];
      const paths = items.flatMap((f) => f.screenshots);
      const { data } = paths.length
        ? await serviceClient().storage.from("feedback").createSignedUrls(paths, 900)
        : { data: [] };
      const links = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
      return ok({ items: items.map((f) => ({ ...f, screenshots: f.screenshots.flatMap((p) => links.get(p) ?? []) })) });
    }
    case "update-feedback":
      await value((sql) => sql`select admin.update_feedback(${c.feedback}, ${c.status}, ${c.priority}, ${c.kind}, ${c.note}) as v`);
      return ok();

    case "operations": {
      const operations = await value((sql) => sql`select admin.operations() as v`);
      return ok({ ...(operations as object), health: await health() });
    }
    case "signins":
      return ok({ items: await rows((sql) => sql`select * from admin.auth_history(${c.page})`) });
    case "figures":
      return ok(await value((sql) => sql`select admin.analytics(${c.since}, ${c.until}) as v`));
  }
}
