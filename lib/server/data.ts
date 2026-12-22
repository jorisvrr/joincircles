import "server-only";
import type { Tables } from "../database.types";
import { communityName } from "../platform";
import type { Viewer } from "./viewer";

export type Person = Tables<"people">;
export const personFields =
  "id, number, designation, verified, joined_at, handle, full_name, first_name, preferred_name, pronouns, headline, company, industry, city, region, country, country_code, specialties, bio, avatar_path, relation, currently, communities, interests, open_to, looking_for, links, shows_gatherings";

/**
 * Where a private photo is shown: Circles' own address for it, which checks Storage's policies as
 * the member when the browser first asks, and never changes, so the photo is fetched only once.
 */
export function photoUrl(bucket: "avatars" | "media" | "chat", path: string) {
  return `/app/photo/${bucket}/${path}`;
}
export async function signed(_: Viewer, bucket: "avatars" | "media" | "chat", paths: (string | null | undefined)[]) {
  return new Map(paths.filter((p): p is string => !!p).map((p) => [p, photoUrl(bucket, p)]));
}

/** Members the viewer may see, by id (blocked, hidden or inactive members are simply absent). */
/** Whether Circles has verified this member (kept apart from their role). */
export const verifiedOf = (p: { verified?: boolean | null } | undefined | null) => !!p?.verified;

export async function people(v: Viewer, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return new Map<string, Person & { avatar?: string }>();
  const { data } = await v.supabase.from("people").select(personFields).in("id", unique);
  return new Map(
    (data ?? []).map((p) => [p.id!, { ...p, avatar: p.avatar_path ? photoUrl("avatars", p.avatar_path) : undefined }]),
  );
}

export const displayName = (p?: { full_name?: string | null; preferred_name?: string | null } | null) =>
  p?.full_name || "A member";

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Amsterdam" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const full = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
export const when = (iso: string) => `${day.format(new Date(iso))} · ${time.format(new Date(iso))}`;
export const longWhen = (iso: string) => full.format(new Date(iso));
export const clock = (iso: string) => time.format(new Date(iso));

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "Now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return day.format(new Date(iso));
}

/** What two members really have in common, in words. Never a score. */
export function common(x: { mutual?: number; communities?: string[]; interests?: string[]; city?: string | false | null }) {
  const [first, second] = (x.interests ?? []).map((i) => i.toLowerCase());
  return [
    x.mutual ? `${x.mutual} mutual connection${x.mutual > 1 ? "s" : ""}` : null,
    ...(x.communities ?? []).slice(0, 2).map((c) => "You're both in " + communityName[c]),
    first ? "You both like " + first + (second ? " and " + second : "") : null,
    x.city ? "Also in " + x.city : null,
  ].filter((line): line is string => !!line);
}
