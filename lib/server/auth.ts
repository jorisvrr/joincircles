import "server-only";
import { z } from "zod";
import { environment } from "./config";

/** Supabase Auth over HTTP, with the reviewer's own token. No service key exists in this project. */
async function auth(
  path: string,
  {
    token,
    body,
    method = body ? "POST" : "GET",
  }: { token?: string; body?: object; method?: "GET" | "POST" | "DELETE" } = {},
) {
  const url = process.env.SUPABASE_URL;
  const apikey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (
    !url ||
    !apikey ||
    (!url.startsWith("https://") && environment() !== "development")
  )
    throw new Error("Missing auth");
  return fetch(url + "/auth/v1/" + path, {
    method,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      apikey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const tokens = z.object({ access_token: z.string().min(1) });

/** Password check only: the token it returns can do nothing until a second factor is added. */
export async function signIn(email: string, password: string) {
  const response = await auth("token?grant_type=password", {
    body: { email, password },
  });
  if (response.status >= 500) throw new Error("auth.unavailable");
  if (response.ok) return tokens.parse(await response.json()).access_token;
}

const person = z.object({
  id: z.uuid(),
  factors: z
    .array(z.object({ id: z.uuid(), factor_type: z.string(), status: z.string() }))
    .nullish(),
});
const claims = z.object({ aal: z.string().optional(), exp: z.number() });
export type Identity = {
  id: string;
  /** True once a one-time code was accepted in this session. */
  verified: boolean;
  /** The confirmed authenticator, if there is one. */
  factor?: string;
  unconfirmed: string[];
  /** When the session ends, in seconds since 1970. */
  expires: number;
};
/**
 * Who a token belongs to. Supabase Auth checks the signature, the expiry and that the session
 * hasn't been ended; only then are the token's own claims read.
 */
export async function identity(token: string): Promise<Identity | undefined> {
  const response = await auth("user", { token });
  if (response.status >= 500) throw new Error("auth.unavailable");
  if (!response.ok) return;
  const user = person.parse(await response.json());
  const claim = claims.parse(
    JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()),
  );
  const totp = (user.factors ?? []).filter((f) => f.factor_type === "totp");
  return {
    id: user.id,
    verified: claim.aal === "aal2",
    factor: totp.find((f) => f.status === "verified")?.id,
    unconfirmed: totp.filter((f) => f.status !== "verified").map((f) => f.id),
    expires: claim.exp,
  };
}

/** Starts setting up an authenticator app. Supabase refuses this once one is confirmed, without a code. */
export async function enroll(token: string, stale: string[]) {
  for (const id of stale) await auth("factors/" + id, { token, method: "DELETE" });
  const response = await auth("factors", {
    token,
    body: { factor_type: "totp", friendly_name: "Circles review", issuer: "Circles" },
  });
  if (!response.ok) throw new Error("auth.enroll");
  const { totp } = z
    .object({ totp: z.object({ qr_code: z.string(), secret: z.string(), uri: z.string().startsWith("otpauth://") }) })
    .parse(await response.json());
  const svg = totp.qr_code.replace(/^data:image\/svg\+xml;utf-?8,/i, "");
  return {
    qr: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
    secret: totp.secret,
    uri: totp.uri,
  };
}

/** Checks a one-time code and returns the session's new, verified token. */
export async function verify(token: string, factor: string, code: string) {
  const challenge = await auth(`factors/${factor}/challenge`, { token, body: {} });
  if (!challenge.ok) throw new Error("auth.challenge");
  const { id } = z.object({ id: z.uuid() }).parse(await challenge.json());
  const response = await auth(`factors/${factor}/verify`, {
    token,
    body: { challenge_id: id, code },
  });
  if (response.status >= 500) throw new Error("auth.unavailable");
  if (response.ok) return tokens.parse(await response.json()).access_token;
}

/** Ends the session at Supabase, so a copied cookie stops working too. */
export async function signOut(token: string) {
  await auth("logout?scope=local", { token, body: {} });
}
