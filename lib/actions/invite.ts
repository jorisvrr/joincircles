"use server";
// Accepting an invitation link: confirm an address with a code, choose a password, become a member.
// Nothing here runs on opening the link; only these actions, started by the person, change anything.
import { randomInt } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { go } from "@/lib/server/fresh";
import { memberClient, serviceClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { allowed, allowedFor, claimHash, db, inviteHash } from "@/lib/server/database";
import { contact, post } from "@/lib/server/mail";
import { mailGaps } from "@/lib/server/config";
import { note } from "@/lib/server/note";
import { reason } from "@/lib/server/reason";
import { invitationCode } from "@/lib/emails/letters";
import { CODE_MINUTES, validDigits, validToken, unusable, type Unusable } from "@/lib/invite-link";
import { MEMBER_NOTICE, password as passwordRule } from "@/lib/platform";

export type InviteResult = { ok?: true; error?: string; gone?: Unusable; email?: string };

const later = { error: "That didn't work just now. Try again in a moment." };
const enough = { error: "Too many attempts. Wait fifteen minutes and try again." };
const why: Record<string, InviteResult> = {
  mismatch: { error: "This invitation is for another email address." },
  member: { error: "This address already has a Circles membership. Sign in instead." },
  team: { error: "This address can't be used to accept an invitation." },
  busy: { error: "Too many codes for this invitation today. Try again tomorrow, or ask for a new link." },
  nocode: { error: "Ask for a code first." },
  stale: { error: "This code has expired. Ask for a new one." },
  locked: { error: "Too many wrong tries. Ask for a new code." },
  wrong: { error: "That code isn't right. Check the latest email from Circles." },
};
/** The answer for an invitation that can't be used (any more), or for a reason above. */
function refusal(state: string): InviteResult {
  if (state in unusable) return { gone: state as Unusable };
  return why[state] ?? later;
}

/** The invitation's address when it has one: then that is the only address it can be accepted with. */
async function address(token: string, typed: string) {
  const [row] = await db()`select admin.invitation_view(${inviteHash(token)}) as v`;
  const view = row.v as { state: string; email: string | null } | null;
  if (!view) return { state: "invalid" as const };
  const email = (view.email ?? typed).trim().toLowerCase();
  return { state: view.state, email };
}

/** Emails a six-digit code to the address. Only its keyed hash is kept, for fifteen minutes. */
export async function sendInviteCode(token: string, typed: string): Promise<InviteResult> {
  if (!platform()) return later;
  if (!validToken(token)) return { gone: "invalid" };
  const h = await headers();
  try {
    if (!(await allowed(h, "invite", 20))) return enough;
    const found = await address(token, typed);
    if (found.state !== "pending") return refusal(found.state);
    const email = found.email!;
    if (!z.email().max(254).safeParse(email).success) return { error: "Enter your email address." };
    if (!(await allowedFor("invite-account", email, 8))) return enough;
    if (mailGaps().length) return { error: "Emails can't be sent right now. Try again later." };
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const hash = inviteHash(token);
    const proof = claimHash(hash, email, code);
    const [row] = await db()`select admin.invitation_code(${hash},${email},${proof}) as r`;
    if (row.r !== "ok") return refusal(row.r);
    const ok = await post(
      { ...invitationCode({ code, minutes: CODE_MINUTES }, { contact: contact() }), to: email, reply: process.env.PRIVACY_EMAIL },
      "invite-code-" + proof.slice(0, 24),
    );
    return ok ? { ok: true } : { error: "The email couldn't be sent. Try again in a moment." };
  } catch (error) {
    console.error("invite.code_failed " + reason(error));
    return later;
  }
}

/** Checks the code before the password is asked for. A wrong one counts against it. */
export async function checkInviteCode(token: string, typed: string, code: string): Promise<InviteResult> {
  if (!platform()) return later;
  if (!validToken(token)) return { gone: "invalid" };
  if (!validDigits(code)) return { error: "Enter the six digits from the email." };
  const h = await headers();
  try {
    if (!(await allowed(h, "invite", 40))) return enough;
    const found = await address(token, typed);
    if (found.state !== "pending") return refusal(found.state);
    const hash = inviteHash(token);
    const [row] = await db()`select admin.invitation_verify(${hash},${found.email!},${claimHash(hash, found.email!, code)}) as v`;
    const state = (row.v as { state: string }).state;
    if (state !== "ok") await note("invitation.refused", found.email!, h);
    /* The code proves the address is theirs, so now it may be shown in full: it is how they sign in. */
    return state === "ok" ? { ok: true, email: found.email! } : refusal(state);
  } catch (error) {
    console.error("invite.check_failed " + reason(error));
    return later;
  }
}

/**
 * Makes the account and redeems the invitation in one transaction. The invitation stays locked until
 * it ends, so a second person, or the same person twice, can never redeem it as well. The account is
 * made only once the code has been checked; if anything after that fails, it is removed again.
 */
export async function acceptInvite(token: string, typed: string, code: string, form: FormData): Promise<InviteResult> {
  if (!platform()) return later;
  if (!validToken(token)) return { gone: "invalid" };
  const chosen = String(form.get("password") ?? "");
  const rule = passwordRule.safeParse(chosen);
  if (!rule.success) return { error: rule.error.issues[0].message };
  if (form.get("terms") !== "on") return { error: "Please confirm you've read the house rules and how Circles uses your information." };
  const h = await headers();
  let email = "";
  let fresh: string | null = null;
  try {
    if (!(await allowed(h, "invite", 40))) return enough;
    const found = await address(token, typed);
    if (found.state !== "pending") return refusal(found.state);
    email = found.email!;
    const hash = inviteHash(token);
    const proof = claimHash(hash, email, code);
    const outcome = await db().begin(async (sql) => {
      const [row] = await sql`select admin.invitation_verify(${hash},${email},${proof}) as v`;
      const checked = row.v as { state: string; user: string | null };
      /* Returned rather than thrown, so a wrong code is still counted. */
      if (checked.state !== "ok") return { refused: checked.state };
      const auth = serviceClient().auth.admin;
      let user = checked.user;
      if (user) {
        /* An account without a membership, and the address is now confirmed: it gets this password. */
        const { error } = await auth.updateUserById(user, { password: chosen, email_confirm: true });
        if (error) throw new Error("auth.password");
      } else {
        const { data, error } = await auth.createUser({ email, password: chosen, email_confirm: true });
        if (error || !data.user) throw new Error("auth.create");
        user = fresh = data.user.id;
      }
      await sql`select admin.invitation_redeem(${hash},${email},${proof},${user},${MEMBER_NOTICE})`;
      return { member: user };
    });
    if ("refused" in outcome) {
      await note("invitation.refused", email, h);
      return refusal(outcome.refused!);
    }
    fresh = null;
    await note("invitation.accepted", outcome.member, h);
  } catch (error) {
    if (fresh) await serviceClient().auth.admin.deleteUser(fresh).catch(() => console.error("auth.leftover"));
    console.error("invite.accept_failed " + reason(error));
    return later;
  }
  const supabase = await memberClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: chosen });
  go(error ? "/app?joined=1" : "/app/welcome");
}
