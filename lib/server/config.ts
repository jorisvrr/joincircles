import "server-only";
import { z } from "zod";
export function environment() {
  return process.env.VERCEL_ENV || "development";
}
export function ready() {
  const env = environment();
  const endpoint = URL.parse(process.env.DATABASE_URL || "");
  if (
    !endpoint ||
    !/^postgres(ql)?:$/.test(endpoint.protocol) ||
    !/^circles_web(\.[a-z0-9-]+)?$/.test(endpoint.username)
  )
    return false;
  const local =
    env === "development" &&
    ["127.0.0.1", "localhost"].includes(endpoint.hostname);
  return !!(
    process.env.DATABASE_URL &&
    process.env.DATA_ENV === env &&
    (process.env.RATE_SECRET?.length ?? 0) >= 32 &&
    (local || process.env.DATABASE_CA)
  );
}
export function intake() {
  if (!ready()) return "closed";
  if (environment() === "production") {
    return process.env.INTAKE === "live" &&
      process.env.PRIVACY_APPROVED === "yes" &&
      process.env.PRIVACY_CONTROLLER?.trim() &&
      z.email().safeParse(process.env.PRIVACY_EMAIL).success &&
      process.env.PRIVACY_ADDRESS?.trim() &&
      process.env.SUPABASE_URL?.startsWith("https://") &&
      process.env.SUPABASE_PUBLISHABLE_KEY
      ? "live"
      : "closed";
  }
  return process.env.INTAKE === "test" ? "test" : "closed";
}
