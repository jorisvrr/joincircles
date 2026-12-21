"use server";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { memberClient, serviceClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { requireMember, requireStatus, viewer } from "@/lib/server/viewer";
import { friendly } from "@/lib/server/errors";
import { origin } from "@/lib/server/origin";
import { openInvitation } from "@/lib/server/staff";
import { handleProblem, normaliseHandle, password, profileForm, safeNext } from "@/lib/platform";

export type FormState = { error?: string; ok?: string; values?: Record<string, string> } | undefined;

const field = (form: FormData, name: string) => String(form.get(name) ?? "");

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email").trim().toLowerCase();
  if (!platform()) return { error: "Circles isn't open yet." };
  if (!z.email().safeParse(email).success || !field(form, "password"))
    return { error: "Enter your email and password.", values: { email } };
  const supabase = await memberClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: field(form, "password") });
  if (error)
    return {
      error:
        error.status === 429
          ? "Too many attempts. Wait a few minutes and try again."
          : "That email and password don't match a membership.",
      values: { email },
    };
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  if (platform()) await (await memberClient()).auth.signOut({ scope: "local" });
  redirect("/sign-in?signed=out");
}

export async function signOutEverywhere() {
  const v = await requireMember("/app/account");
  await v.supabase.auth.signOut({ scope: "global" });
  redirect("/sign-in?signed=out");
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email").trim().toLowerCase();
  if (!platform()) return { error: "Circles isn't open yet." };
  if (!z.email().safeParse(email).success) return { error: "Enter the email address of your membership." };
  const supabase = await memberClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: (await origin()) + "/auth/callback?next=/account/password",
  });
  if (error?.status === 429) return { error: "Too many requests. Wait a few minutes and try again." };
  // The same answer whether or not the address belongs to a member.
  return { ok: "If that address belongs to a membership, a link to choose a new password is on its way. It works once, for an hour." };
}

function checkPassword(form: FormData) {
  const pw = field(form, "password");
  const parsed = password.safeParse(pw);
  if (!parsed.success) return parsed.error.issues[0].message;
  if (pw !== field(form, "confirm")) return "The two passwords don't match.";
  return null;
}

export async function setNewPassword(_: FormState, form: FormData): Promise<FormState> {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  const problem = checkPassword(form);
  if (problem) return { error: problem };
  const { error } = await v.supabase.auth.updateUser({ password: field(form, "password") });
  if (error) return { error: error.code === "same_password" ? "Choose a password you haven't used here." : "Your link has expired. Ask for a new one." };
  redirect(v.member.status === "active" ? "/app/account?password=changed" : "/app/today");
}

/** Step one after the invitation link: choose a password and accept the terms. */
/**
 * Step two of joining: the invitation link proves nothing on its own (it may have been forwarded),
 * so Supabase Auth emails a sign-in link to the invited address. Opening that link verifies the
 * email and leads to /activate, where the member chooses a password.
 */
export async function sendJoinLink(token: string, _: FormState): Promise<FormState> {
  if (!platform()) return { error: "Circles isn't open yet." };
  const invitation = await openInvitation(token);
  if (!invitation) return { error: "This invitation link isn't valid any more. Ask the person who invited you for a new one." };
  const supabase = await memberClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: invitation.email,
    options: { shouldCreateUser: false, emailRedirectTo: (await origin()) + "/auth/callback?next=/activate" },
  });
  if (error?.status === 429) return { error: "A link was sent a moment ago. Wait a minute before asking for another." };
  if (error) return { error: "The email couldn't be sent. Try again in a few minutes." };
  return { ok: "Sent. Open the link in the email on this device to continue. It works once, for an hour." };
}

export async function activate(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireStatus("invited");
  const problem = checkPassword(form);
  if (problem) return { error: problem };
  if (form.get("terms") !== "on") return { error: "Please confirm you've read how Circles uses your information." };
  const { error } = await v.supabase.auth.updateUser({ password: field(form, "password") });
  if (error) return { error: "That password couldn't be saved. Try another." };
  const { error: failed } = await v.supabase.rpc("activate");
  if (failed) return { error: friendly(failed) };
  redirect("/welcome");
}

export async function handleStatus(value: string) {
  const problem = handleProblem(value);
  if (problem) return { state: "format", message: problem };
  const v = await viewer();
  if (!v) return { state: "unavailable", message: "Sign in again." };
  const { data, error } = await v.supabase.rpc("handle_available", { candidate: normaliseHandle(value) });
  if (error) return { state: "unavailable", message: friendly(error) };
  return { state: data ?? "unavailable" };
}

function profileValues(form: FormData) {
  return profileForm.safeParse({
    full_name: field(form, "full_name"),
    preferred_name: field(form, "preferred_name"),
    pronouns: field(form, "pronouns"),
    headline: field(form, "headline"),
    company: field(form, "company"),
    industry: field(form, "industry"),
    city: field(form, "city"),
    country: field(form, "country"),
    bio: field(form, "bio"),
    currently: field(form, "currently"),
    communities: form.getAll("communities").map(String),
    interests: form.getAll("interests").map(String),
    open_to: form.getAll("open_to").map(String),
  });
}

/** Step two: the profile. A name and a handle open Circles. */
export async function completeProfile(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireStatus("onboarding");
  const parsed = profileValues(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const handle = normaliseHandle(field(form, "handle"));
  const problem = handleProblem(handle);
  if (problem) return { error: problem };
  const { error } = await v.supabase
    .from("profiles")
    .update({ ...parsed.data, handle })
    .eq("member_id", v.id);
  if (error) return { error: error.code === "23505" ? "That handle is already taken. Try another." : friendly(error) };
  const { error: failed } = await v.supabase.rpc("complete_profile");
  if (failed) return { error: friendly(failed) };
  redirect("/app/today?welcome=1");
}

/** Deleting an account: the password again, then everything that belonged to the member goes. */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember("/app/account/delete");
  if (v.member.designation === "founder")
    return { error: "The founder's account can't be deleted here." };
  if (field(form, "confirm") !== "DELETE") return { error: "Type DELETE to confirm." };
  const config = platform()!;
  const check = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: wrong } = await check.auth.signInWithPassword({ email: v.email, password: field(form, "password") });
  if (wrong) return { error: "That password isn't right." };
  await check.auth.signOut({ scope: "global" }).catch(() => {});
  const admin = serviceClient();
  for (const bucket of ["avatars", "media"]) {
    const { data } = await admin.storage.from(bucket).list(v.id, { limit: 1000 });
    if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${v.id}/${f.name}`));
  }
  const { error } = await admin.auth.admin.deleteUser(v.id);
  if (error) return { error: "Your account couldn't be deleted. Try again, or contact Circles." };
  await v.supabase.auth.signOut({ scope: "local" }).catch(() => {});
  redirect("/sign-in?deleted=1");
}
