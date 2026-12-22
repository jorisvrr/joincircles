import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { memberClient } from "./supabase";
import { platform } from "./platform";
import type { Tables } from "../database.types";

export const features = ["concierge", "feed", "discovery", "messaging", "gatherings"] as const;
export type Feature = (typeof features)[number];
/** What staff have switched on. The database enforces the same values; this only shapes the pages. */
export type Settings = Record<Feature | "beta" | "maintenance" | "member_access" | "survey" | "open", boolean>;

export type Viewer = {
  supabase: Awaited<ReturnType<typeof memberClient>>;
  id: string;
  email: string;
  member: Pick<Tables<"members">, "id" | "number" | "status" | "onboarding_step" | "designation" | "invited_at" | "joined_at">;
  profile: Tables<"profiles">;
  settings: Settings;
};

/**
 * The signed-in member for this request, or null. Supabase Auth is asked each time, so a session that
 * was ended on another device stops working here straight away.
 */
export const viewer = cache(async (): Promise<Viewer | null> => {
  if (!platform()) return null;
  const supabase = await memberClient();
  /* Asked together, so the check with Auth costs no extra wait. The rows are only used once Auth has said yes. */
  const [{ data }, { data: member }, { data: profile }, { data: settings }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("members").select("id, number, status, onboarding_step, designation, invited_at, joined_at").maybeSingle(),
    supabase.from("profiles").select("*").maybeSingle(),
    supabase.rpc("platform_settings"),
  ]);
  if (!data.user) return null;
  if (!settings) throw new Error("platform.settings");
  if (!member || !profile || member.id !== data.user.id || profile.member_id !== data.user.id) return null;
  return {
    supabase,
    id: data.user.id,
    email: data.user.email ?? "",
    member,
    profile,
    settings: settings as Settings,
  };
});

/** Where someone who isn't an active member belongs. */
function elsewhere(v: Viewer) {
  if (!v.settings.open || !["active", "onboarding"].includes(v.member.status)) return "/app/paused";
  return v.member.status === "onboarding" ? "/app/welcome" : null;
}

/** Pages inside Circles: active members only. Everyone else goes where they belong. */
export async function requireMember(path?: string) {
  const v = await viewer();
  if (!v) {
    const here = path ?? (await headers()).get("x-circles-path") ?? "/app/today";
    redirect("/app?next=" + encodeURIComponent(here));
  }
  const place = elsewhere(v);
  if (place) redirect(place);
  return v;
}

/** Setting up a profile, before the member is visible to anyone. */
export async function requireOnboarding() {
  const v = await viewer();
  if (!v) redirect("/app");
  const place = elsewhere(v);
  if (place !== "/app/welcome") redirect(place ?? "/app/today");
  return v;
}
export { elsewhere };
