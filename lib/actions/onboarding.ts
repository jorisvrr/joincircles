"use server";
// Setting up a profile, one step at a time. Each step is saved before the next one opens, so a member
// can stop anywhere and carry on later, on any device.
import { after } from "next/server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { friendly } from "@/lib/server/errors";
import { contact } from "@/lib/server/mail";
import { sendToMember } from "@/lib/server/member-mail";
import { origin } from "@/lib/server/origin";
import { requireMember, requireOnboarding, viewer, type Viewer } from "@/lib/server/viewer";
import { welcome } from "@/lib/emails/letters";
import { handleProblem, normaliseHandle, onboardingSteps, readLinks, readPart, type OnboardingStep } from "@/lib/platform";
import { updateNotifications } from "@/lib/server/preferences";
import type { FormState } from "./auth";
import type { TablesUpdate } from "../database.types";

export async function handleStatus(value: string): Promise<{ state: string; message?: string }> {
  const problem = handleProblem(value);
  if (problem) return { state: "format", message: problem };
  const v = await viewer();
  if (!v) return { state: "unavailable", message: "Sign in again." };
  const { data, error } = await v.supabase.rpc("handle_available", { candidate: normaliseHandle(value) });
  if (error) return { state: "unavailable", message: friendly(error) };
  return { state: data ?? "unavailable" };
}

/** What a step changes in the profile, or what is wrong with it. */
function changes(step: OnboardingStep, form: FormData): { error: string } | { profile: TablesUpdate<"profiles"> } {
  if (step === "links") {
    const read = readLinks(form);
    return "error" in read ? read : { profile: { links: read.links } };
  }
  if (step === "name") {
    const read = readPart("name", form);
    if (!read.success) return { error: read.error.issues[0].message };
    const handle = normaliseHandle(String(form.get("handle") ?? ""));
    const problem = handleProblem(handle);
    return problem ? { error: problem } : { profile: { ...read.data, handle } };
  }
  if (step === "place" || step === "work" || step === "about" || step === "interests") {
    const read = readPart(step, form);
    return read.success ? { profile: read.data } : { error: read.error.issues[0].message };
  }
  return { profile: {} };
}

export async function saveStep(step: OnboardingStep, _: FormState, form: FormData): Promise<FormState> {
  const v = await requireOnboarding();
  const at = onboardingSteps.indexOf(step);
  if (at < 0) return { error: "That step isn't available." };
  if (step === "card") return finish(v);
  const read = changes(step, form);
  if ("error" in read) return { error: read.error };
  if (Object.keys(read.profile).length) {
    const { error } = await v.supabase.from("profiles").update(read.profile).eq("member_id", v.id);
    if (error)
      return { error: error.code === "23505" ? "That username is already taken. Try another." : friendly(error) };
  }
  if (step === "preferences") {
    const error = await updateNotifications(v, form, true);
    if (error) return { error };
  }
  const next = onboardingSteps[at + 1];
  const reached = onboardingSteps.indexOf(v.member.onboarding_step as OnboardingStep);
  const { error } = await v.supabase.rpc("onboarding_reached", {
    done: step,
    next: onboardingSteps[Math.max(reached, at + 1)],
  });
  if (error) return { error: friendly(error) };
  redirect(reached > at + 1 ? "/app/welcome?step=" + next : "/app/welcome");
}

async function finish(v: Viewer): Promise<FormState> {
  const { error } = await v.supabase.rpc("finish_onboarding");
  if (error) return { error: friendly(error) };
  const link = (await origin()) + "/app/today";
  after(() =>
    sendToMember(
      v.id,
      v.email,
      "welcome",
      welcome({ fullName: v.profile.first_name, number: String(v.member.number).padStart(6, "0"), link }, { contact: contact() }),
      "once",
    ).catch(() => console.error("mail.unavailable")),
  );
  redirect("/app/today");
}

/** The short welcome has been seen, and doesn't come back. */
export async function seenWelcome() {
  const v = await requireMember();
  await v.supabase.from("member_settings").update({ welcomed_at: new Date().toISOString() }).eq("member_id", v.id);
  refresh();
}
