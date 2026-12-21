import "server-only";
import { cookies } from "next/headers";
import { environment } from "./config";
import { identity, type Identity } from "./auth";
import { isReviewer } from "./review";

/** Signed out after half an hour without activity, and after an hour in any case. */
export const IDLE = 30 * 60;

const secure = () => environment() !== "development";
const name = () => (secure() ? "__Secure-circles-review" : "circles-review");
/** Sent only to the review room, never readable by scripts, never attached to a request from another site. */
const settings = () => ({
  path: "/" + process.env.REVIEW_PATH,
  httpOnly: true,
  sameSite: "strict" as const,
  secure: secure(),
});

export async function readSession() {
  return (await cookies()).get(name())?.value;
}
export async function keepSession(token: string, expires: number) {
  const left = Math.floor(expires - Date.now() / 1000);
  (await cookies()).set(name(), token, {
    ...settings(),
    maxAge: Math.max(0, Math.min(IDLE, left)),
  });
}
export async function dropSession() {
  (await cookies()).set(name(), "", { ...settings(), maxAge: 0 });
}

export type Stage = "password" | "enroll" | "code" | "ready";
/** What a session may do next. Only "ready" (password, one-time code and allowlist) sees anything. */
export function stage(user: Identity): Stage {
  return !user.factor ? "enroll" : user.verified ? "ready" : "code";
}
/** The reviewer behind a token: a live Supabase session whose user is on the allowlist now. */
export async function reviewer(token: string | undefined) {
  if (!token) return;
  const user = await identity(token);
  if (user && (await isReviewer(user.id))) return user;
}
