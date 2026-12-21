"use server";
// Signing in, joining, passwords and leaving. Everything here runs before, or decides, who someone is.
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { memberClient, serviceClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { requireMember, viewer } from "@/lib/server/viewer";
import { accessHash, allowed, allowedFor, db, origins } from "@/lib/server/database";
import { origin } from "@/lib/server/origin";
import { contact } from "@/lib/server/mail";
import { sendToMember } from "@/lib/server/member-mail";
import { reason } from "@/lib/server/reason";
import { newPassword, passwordChanged } from "@/lib/emails/letters";
import { normaliseCode, validCode } from "@/lib/access-code";
import { password, safeNext } from "@/lib/platform";

export type FormState = { error?: string; ok?: string } | undefined;

const field = (form: FormData, name: string) => String(form.get(name) ?? "");
const address = (form: FormData) => field(form, "email").trim().toLowerCase();
const closed = { error: "Circles isn't open yet." };
const later = { error: "That didn't work just now. Try again in a moment." };
const enough = { error: "Too many attempts. Wait fifteen minutes and try again." };
const RESET_MINUTES = 60;

/** Adds to the security record. Never in the way of what someone is doing. */
async function note(what: string, who: string, h: Headers) {
  await db()`select admin.note_auth(${what},${who},${origins(h)})`.catch(() => console.error("security.not_recorded"));
}
/** A client that is nobody's session: for checking a password or a link. */
function stranger() {
  const { url, key } = platform()!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function checkPassword(form: FormData) {
  const parsed = password.safeParse(field(form, "password"));
  return parsed.success ? null : parsed.error.issues[0].message;
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  if (!platform()) return closed;
  const email = address(form);
  if (!z.email().safeParse(email).success || !field(form, "password"))
    return { error: "Enter your email and password." };
  const h = await headers();
  try {
    if (!(await allowed(h, "member", 40)) || !(await allowedFor("member-account", email, 15))) {
      await note("signin.limited", email, h);
      return enough;
    }
  } catch {
    return later;
  }
  const supabase = await memberClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: field(form, "password") });
  if (error || !data.user) {
    if (error && (!error.status || error.status >= 500)) return later;
    if (error?.status === 429) return enough;
    await note("signin.refused", email, h);
    return { error: "That email and password don't match a membership." };
  }
  const { data: member } = await supabase.from("members").select("id").maybeSingle();
  if (!member) {
    /* A right password for an account that isn't a member gets the same answer as a wrong one. */
    await supabase.auth.signOut({ scope: "local" });
    await note("signin.refused", email, h);
    return { error: "That email and password don't match a membership." };
  }
  await note("signin", data.user.id, h);
  redirect(safeNext(form.get("next")));
}

/**
 * An invitation: the email address, the code sent to it, and a password of their own. The code is used
 * up in the same transaction that sets the password, so it is never spent for nothing.
 */
export async function join(_: FormState, form: FormData): Promise<FormState> {
  if (!platform()) return closed;
  const email = address(form);
  const code = normaliseCode(field(form, "code"));
  if (!z.email().safeParse(email).success) return { error: "Enter the email address your invitation was sent to." };
  if (!code) return { error: "Enter the code from your invitation." };
  const problem = checkPassword(form);
  if (problem) return { error: problem };
  if (form.get("terms") !== "on") return { error: "Please confirm you've read how Circles uses your information." };
  const h = await headers();
  try {
    if (!(await allowed(h, "join", 30)) || !(await allowedFor("join-account", email, 10))) {
      await note("signin.limited", email, h);
      return enough;
    }
    const member = await db().begin(async (sql) => {
      if (!validCode(code)) return;
      const [row] = await sql`select admin.redeem_code(${email},${accessHash(email, code)}) as member`;
      /* A wrong guess is saved as well: it counts against the code. */
      if (!row.member) return;
      const { error } = await serviceClient().auth.admin.updateUserById(row.member, {
        password: field(form, "password"),
        email_confirm: true,
      });
      if (error) throw new Error("auth.password");
      return row.member as string;
    });
    await note(member ? "code.used" : "code.refused", member ?? email, h);
    if (!member)
      return { error: "That code doesn't open an invitation for this address. Check both, or ask us for a new code." };
  } catch (error) {
    console.error("join.failed " + reason(error));
    return later;
  }
  const supabase = await memberClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: field(form, "password") });
  redirect(error ? "/app?joined=1" : "/app/welcome");
}

export async function signOut() {
  if (platform()) await (await memberClient()).auth.signOut({ scope: "local" });
  redirect("/app?signed=out");
}

export async function signOutEverywhere() {
  const v = await viewer();
  if (!v) redirect("/app");
  await v.supabase.auth.signOut({ scope: "global" });
  await note("signout.everywhere", v.id, await headers());
  redirect("/app?signed=everywhere");
}

/** Emails a link to choose a new password. The answer is the same, and as fast, for any address. */
export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  if (!platform()) return closed;
  const email = address(form);
  if (!z.email().safeParse(email).success) return { error: "Enter the email address of your membership." };
  const h = await headers();
  try {
    if (!(await allowed(h, "reset", 20)) || !(await allowedFor("reset-account", email, 4))) return enough;
  } catch {
    return later;
  }
  const base = await origin();
  after(async () => {
    try {
      const [{ member }] = await db()`select admin.recoverable(${email}) as member`;
      if (!member) return;
      const { data, error } = await serviceClient().auth.admin.generateLink({ type: "recovery", email });
      if (error) throw error;
      /* After the # it never reaches a server log, and opening the page changes nothing by itself. */
      const link = `${base}/app/password#k=${data.properties.hashed_token}`;
      await sendToMember(member, email, "password", newPassword({ link, minutes: RESET_MINUTES }, { contact: contact() }));
      await db()`select admin.note_auth('password.requested',${member as string},${origins(h)})`;
    } catch (error) {
      console.error("password.link_failed " + reason(error));
    }
  });
  return { ok: "If that address belongs to a membership, a link to choose a new password is on its way. It works once, for an hour." };
}

/** Saves a new password, ends every other session, says so by email, and signs in here. */
async function replacePassword(member: string, email: string, value: string, h: Headers) {
  const { error } = await serviceClient().auth.admin.updateUserById(member, { password: value });
  if (error) return false;
  await note("password.changed", member, h);
  after(() => sendToMember(member, email, "security", passwordChanged({ contact: contact() })).catch(() => console.error("mail.unavailable")));
  const supabase = await memberClient();
  await supabase.auth.signInWithPassword({ email, password: value });
  await supabase.auth.signOut({ scope: "others" });
  return true;
}

export async function setNewPassword(_: FormState, form: FormData): Promise<FormState> {
  if (!platform()) return closed;
  const problem = checkPassword(form);
  if (problem) return { error: problem };
  const token = field(form, "token");
  const expired = { error: "This link has expired or was already used. Ask for a new one." };
  if (!/^[a-z0-9_-]{20,200}$/i.test(token)) return expired;
  const h = await headers();
  if (!(await allowed(h, "reset", 20).catch(() => false))) return enough;
  const { data, error } = await stranger().auth.verifyOtp({ token_hash: token, type: "recovery" });
  if (error || !data.user?.email) return expired;
  if (!(await replacePassword(data.user.id, data.user.email, field(form, "password"), h))) return later;
  redirect("/app/today");
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember("/app/account/password");
  const problem = checkPassword(form);
  if (problem) return { error: problem };
  if (field(form, "password") === field(form, "current")) return { error: "Choose a password you don't use here yet." };
  const h = await headers();
  if (!(await allowedFor("member-account", v.email, 15).catch(() => false))) return enough;
  const check = stranger();
  const { error } = await check.auth.signInWithPassword({ email: v.email, password: field(form, "current") });
  if (error) return { error: "Your current password isn't right." };
  if (!(await replacePassword(v.id, v.email, field(form, "password"), h))) return later;
  return { ok: "Changed. Other devices have been signed out." };
}

/** Leaving Circles: the password once more, then everything that belonged to the member goes. */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember("/app/account/delete");
  if (v.member.designation === "founder") return { error: "The founder's account can't be deleted here." };
  if (field(form, "confirm").trim().toUpperCase() !== "DELETE") return { error: "Type DELETE to confirm." };
  const h = await headers();
  if (!(await allowedFor("member-account", v.email, 15).catch(() => false))) return enough;
  const { error: wrong } = await stranger().auth.signInWithPassword({ email: v.email, password: field(form, "password") });
  if (wrong) return { error: "That password isn't right." };
  const admin = serviceClient();
  try {
    await removePhotos(v.id);
    const { error } = await admin.auth.admin.deleteUser(v.id);
    if (error) throw error;
  } catch (error) {
    console.error("account.delete_failed " + reason(error));
    return { error: "Your account couldn't be deleted. Try again, or write to us." };
  }
  await note("account.deleted", v.id, h);
  await v.supabase.auth.signOut({ scope: "local" }).catch(() => {});
  redirect("/app?deleted=1");
}
async function removePhotos(member: string) {
  const storage = serviceClient().storage;
  for (const bucket of ["avatars", "media", "chat", "feedback"])
    for (;;) {
      const { data, error } = await storage.from(bucket).list(member, { limit: 500 });
      if (error) throw error;
      if (!data.length) break;
      const { error: kept } = await storage.from(bucket).remove(data.map((f) => `${member}/${f.name}`));
      if (kept) throw kept;
    }
}
