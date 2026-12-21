import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { memberClient } from "./supabase";
import { platform } from "./platform";
import type { Tables } from "../database.types";

export type Viewer = {
  supabase: Awaited<ReturnType<typeof memberClient>>;
  id: string;
  email: string;
  member: Tables<"members">;
  profile: Tables<"profiles">;
};

/** The signed-in member for this request, verified with Supabase Auth, or null. */
export const viewer = cache(async (): Promise<Viewer | null> => {
  if (!platform()) return null;
  const supabase = await memberClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;
  const [{ data: member }, { data: profile }] = await Promise.all([
    supabase.from("members").select("*").maybeSingle(),
    supabase.from("profiles").select("*").maybeSingle(),
  ]);
  if (!member || !profile) return null;
  return { supabase, id, email: String(data.claims.email ?? ""), member, profile };
});

const home: Record<string, string> = {
  invited: "/activate",
  onboarding: "/welcome",
  suspended: "/app/paused",
  revoked: "/app/paused",
};

/** Pages inside Circles: active members only. Everyone else goes where they belong. */
export async function requireMember(path?: string) {
  const v = await viewer();
  if (!v) {
    const here = path ?? (await headers()).get("x-circles-path") ?? "/app/today";
    redirect("/sign-in?next=" + encodeURIComponent(here));
  }
  if (v.member.status !== "active") redirect(home[v.member.status] ?? "/app/paused");
  return v;
}

/** Steps before access (activation, onboarding): a session with the matching status. */
export async function requireStatus(status: "invited" | "onboarding") {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (v.member.status !== status)
    redirect(v.member.status === "active" ? "/app/today" : (home[v.member.status] ?? "/app/paused"));
  return v;
}
