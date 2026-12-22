import "server-only";
import { environment } from "./config";

/**
 * The member platform's gate. It answers only when Supabase is configured for this environment:
 * production needs PLATFORM=live and an https Supabase URL; previews and local runs need
 * PLATFORM=test or live. DATA_ENV must name this environment, as it must for the intake, so a
 * preview can never be pointed at the production project by accident.
 */
export function platform() {
  const env = environment();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const mode = process.env.PLATFORM;
  if (!url || !key || process.env.DATA_ENV !== env) return null;
  if (env !== "development" && !url.startsWith("https://")) return null;
  if (env === "production" ? mode !== "live" : mode !== "live" && mode !== "test")
    return null;
  return { url, key };
}

export const secure = () => environment() !== "development";

/**
 * HttpOnly session cookies, sent to /app only: the browser never holds the refresh token, and neither
 * the public site nor the review room ever receives a member's session.
 */
export const cookieOptions = () => ({
  name: secure() ? "__Secure-circles-member" : "circles-member",
  httpOnly: true,
  secure: secure(),
  sameSite: "lax" as const,
  path: "/app",
});

export const vapid = () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject?.startsWith("mailto:")
    ? { publicKey, privateKey, subject }
    : null;
};
