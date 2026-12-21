import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
export function environment() {
  return process.env.VERCEL_ENV || "development";
}
/** The settings the database connection still needs, by name. Never returns a value. */
function connection(): string[] {
  const env = environment();
  const endpoint = URL.parse(process.env.DATABASE_URL || "");
  const local =
    env === "development" &&
    ["127.0.0.1", "localhost"].includes(endpoint?.hostname ?? "");
  const missing: string[] = [];
  if (
    !endpoint ||
    !/^postgres(ql)?:$/.test(endpoint.protocol) ||
    !/^circles_web(\.[a-z0-9-]+)?$/.test(endpoint.username)
  )
    missing.push("DATABASE_URL");
  if (!local && !process.env.DATABASE_CA) missing.push("DATABASE_CA");
  if (process.env.DATA_ENV !== env) missing.push("DATA_ENV");
  if ((process.env.RATE_SECRET?.length ?? 0) < 32) missing.push("RATE_SECRET");
  return missing;
}
export function ready() {
  return connection().length === 0;
}
/**
 * What still keeps applications closed: the names of settings that are absent or not valid for
 * this environment. Shown to signed-in reviewers and written to the server log, never to visitors.
 */
export function blockers(): string[] {
  const missing = connection();
  if (environment() !== "production")
    return process.env.INTAKE === "test" ? missing : [...missing, "INTAKE"];
  if (!process.env.SUPABASE_URL?.startsWith("https://"))
    missing.push("SUPABASE_URL");
  if (!process.env.SUPABASE_PUBLISHABLE_KEY)
    missing.push("SUPABASE_PUBLISHABLE_KEY");
  if (!process.env.PRIVACY_CONTROLLER?.trim())
    missing.push("PRIVACY_CONTROLLER");
  if (!process.env.PRIVACY_ADDRESS?.trim()) missing.push("PRIVACY_ADDRESS");
  if (!z.email().safeParse(process.env.PRIVACY_EMAIL).success)
    missing.push("PRIVACY_EMAIL");
  if (process.env.PRIVACY_APPROVED !== "yes") missing.push("PRIVACY_APPROVED");
  if (!room()) missing.push("REVIEW_PATH");
  if (process.env.INTAKE !== "live") missing.push("INTAKE");
  return missing;
}
/** The private address of the review room. Without a valid one there is no review room at all. */
function room() {
  const path = process.env.REVIEW_PATH ?? "";
  return /^[a-z0-9](?:[a-z0-9-]{10,62})[a-z0-9]$/.test(path) ? path : undefined;
}
/** Whether a first path segment is the review room. An extra precaution: access never depends on it. */
export function isRoom(segment: string) {
  const path = room();
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return !!path && timingSafeEqual(digest(path), digest(segment));
}
/** Settings the emails still need, by name. The form can be open without them. */
export function mailGaps(): string[] {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY?.startsWith("re_")) missing.push("RESEND_API_KEY");
  if (!/^[^<>\r\n]+ <[^\s<>@]+@[^\s<>@]+>$/.test(process.env.MAIL_FROM ?? ""))
    missing.push("MAIL_FROM");
  if (!z.email().safeParse(process.env.NOTIFY_EMAIL).success)
    missing.push("NOTIFY_EMAIL");
  return missing;
}
export function intake() {
  if (blockers().length) return "closed";
  return environment() === "production" ? "live" : "test";
}
