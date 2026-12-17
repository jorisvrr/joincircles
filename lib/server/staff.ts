import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import type postgres from "postgres";
import type { Command } from "../review";
import { staffActions } from "../review";
import { serviceClient } from "./supabase";
import { platform } from "./platform";
import { origin } from "./origin";
import { deliver } from "./push";
import { db } from "./database";
import { ready } from "./config";

type StaffCommand = Extract<Command, { action: (typeof staffActions)[number] }>;
type Result = { status: number; data?: unknown };

export const isStaffCommand = (command: Command): command is StaffCommand =>
  (staffActions as readonly string[]).includes(command.action);

/** Invitation links last a week; only the SHA-256 of the token is stored. */
const INVITATION_DAYS = 7;
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Errors raised by the admin.* functions are written for people; pass them on with a fitting status. */
function refusal(error: unknown): Result | undefined {
  const e = error as { code?: string; message?: string };
  const status: Record<string, number> = { "42501": 403, P0002: 404, "23505": 409, "22023": 400, P0001: 400 };
  if (e?.code && status[e.code]) return { status: status[e.code], data: { error: e.message } };
}

/** Pushes the member's newest notifications once the response has gone. */
function pushTo(members: () => Promise<string[]>) {
  after(async () => {
    try {
      await deliver(await members());
    } catch {
      console.error("push.unavailable");
    }
  });
}
async function requestMember(request: string) {
  const { data } = await serviceClient().from("concierge_requests").select("member_id").eq("id", request).maybeSingle();
  return data ? [data.member_id] : [];
}

/**
 * Runs one staff command inside the caller's transaction, after circles.actor has been set to the
 * verified Supabase user. Every function checks admin.staff itself and records changes in
 * admin.actions; this layer adds only what needs Supabase Auth (creating, banning) and push.
 */
export async function staff(sql: postgres.TransactionSql, command: StaffCommand): Promise<Result> {
  try {
    return await sql.savepoint((sp) => run(sp, command));
  } catch (error) {
    const known = refusal(error);
    if (known) return known;
    throw error;
  }
}

async function run(sql: postgres.TransactionSql, c: StaffCommand): Promise<Result> {
  switch (c.action) {
    case "whoami": {
      const [row] = await sql`select admin.whoami() as role`;
      return row.role ? { status: 200, data: { role: row.role } } : { status: 403 };
    }
    case "overview": {
      const [row] = await sql`select admin.overview() as o`;
      return { status: 200, data: row.o };
    }
    case "history": {
      const rows = await sql`select * from admin.history(${c.page})`;
      return { status: 200, data: { items: rows } };
    }
    case "invitation": {
      const [row] = await sql`select admin.invitation_for(${c.id}) as i`;
      return { status: 200, data: { invitation: row.i } };
    }
    case "invite": {
      if (!platform() || !process.env.SUPABASE_SECRET_KEY)
        return { status: 503, data: { error: "The member platform isn't configured on this deployment." } };
      const [row] = await sql`select admin.invitable(${c.id}) as i`;
      const info = row.i as { email: string; user: string | null };
      let user = info.user;
      if (!user) {
        // An Auth user with no password: nobody can sign in as it until the invited person opens the
        // /join link and then the sign-in link Supabase Auth emails to this address, which is what
        // proves the address is theirs. (Marked confirmed only so that email sign-in isn't treated
        // as a sign-up, which stays disabled.) They choose a password on /activate.
        const { data, error } = await serviceClient().auth.admin.createUser({ email: info.email, email_confirm: true });
        if (error || !data.user) throw new Error("auth.create");
        user = data.user.id;
      }
      const token = randomBytes(32).toString("base64url");
      const expires = new Date(Date.now() + INVITATION_DAYS * 86_400_000).toISOString();
      const [made] = await sql`select admin.record_invitation(${c.id}, ${user}, ${expires}, ${tokenHash(token)}) as number`;
      return {
        status: 200,
        data: { link: (await origin()) + "/join/" + token, expires, number: made.number, email: info.email },
      };
    }
    case "revoke-invitation": {
      await sql`select admin.revoke_invitation(${c.member})`;
      return { status: 200 };
    }
    case "members": {
      const rows = await sql`select * from admin.members(${c.search}, ${c.status}, ${c.page})`;
      return { status: 200, data: { items: rows, total: Number(rows[0]?.total ?? 0) } };
    }
    case "member": {
      const [row] = await sql`select admin.member(${c.member}) as m`;
      return row.m ? { status: 200, data: row.m } : { status: 404 };
    }
    case "member-status": {
      const [row] = await sql`select admin.set_status(${c.member}, ${c.change}, ${c.note}) as status`;
      if (c.change === "revoke") {
        // A revoked member can't sign in again; row-level security already shows them nothing.
        const { error } = await serviceClient().auth.admin.updateUserById(c.member, { ban_duration: "876000h" });
        if (error) throw new Error("auth.ban");
      }
      return { status: 200, data: { status: row.status } };
    }
    case "reports": {
      const rows = await sql`select * from admin.reports(${c.status})`;
      return { status: 200, data: { items: rows } };
    }
    case "resolve-report": {
      await sql`select admin.resolve_report(${c.report}, ${c.outcome}, ${c.note})`;
      return { status: 200 };
    }
    case "remove-content": {
      await sql`select admin.remove_content(${c.report}, ${c.note})`;
      return { status: 200 };
    }
    case "gatherings": {
      const rows = await sql`select * from admin.gatherings(${c.upcoming})`;
      return { status: 200, data: { items: rows } };
    }
    case "cancel-gathering": {
      await sql`select admin.cancel_gathering(${c.gathering}, ${c.note})`;
      pushTo(async () => {
        const { data } = await serviceClient()
          .from("gathering_guests")
          .select("member_id")
          .eq("gathering_id", c.gathering)
          .in("state", ["attending", "invited", "requested"]);
        return (data ?? []).map((g) => g.member_id);
      });
      return { status: 200 };
    }
    case "concierge": {
      const rows = await sql`select * from admin.concierge(${c.status})`;
      return { status: 200, data: { items: rows } };
    }
    case "concierge-request": {
      const [row] = await sql`select admin.concierge_request(${c.request}) as r`;
      return row.r ? { status: 200, data: row.r } : { status: 404 };
    }
    case "concierge-reply": {
      await sql`select admin.concierge_reply(${c.request}, ${c.body})`;
      pushTo(() => requestMember(c.request));
      return { status: 200 };
    }
    case "concierge-status": {
      await sql`select admin.concierge_set_status(${c.request}, ${c.status}, ${c.note})`;
      pushTo(() => requestMember(c.request));
      return { status: 200 };
    }
    case "concierge-propose": {
      const [row] = await sql`select admin.concierge_propose(${c.request}, ${c.title}, ${c.details},
        ${c.starts || null}, ${c.ends || null}, ${c.location}) as id`;
      pushTo(() => requestMember(c.request));
      return { status: 200, data: { id: row.id } };
    }
    case "concierge-withdraw": {
      await sql`select admin.concierge_withdraw(${c.proposal})`;
      return { status: 200 };
    }
    case "concierge-note": {
      await sql`select admin.concierge_note(${c.request}, ${c.body})`;
      return { status: 200 };
    }
  }
}

/** The open invitation behind a /join link, or null for a link that is malformed, used, revoked or expired. */
export async function openInvitation(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !ready()) return null;
  const [row] = await db()`select admin.open_invitation(${tokenHash(token)}) as o`;
  return (row?.o ?? null) as { email: string; name: string; expires_at: string } | null;
}
