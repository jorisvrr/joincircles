import "server-only";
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
  if (process.env.INTAKE !== "live") missing.push("INTAKE");
  return missing;
}
export function intake() {
  if (blockers().length) return "closed";
  return environment() === "production" ? "live" : "test";
}
