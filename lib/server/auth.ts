import "server-only";
import { z } from "zod";
import { environment } from "./config";

async function auth(path: string, token?: string, body?: object) {
  const url = process.env.SUPABASE_URL;
  const apikey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (
    !url ||
    !apikey ||
    (!url.startsWith("https://") && environment() !== "development")
  )
    throw new Error("Missing auth");
  return fetch(url + "/auth/v1/" + path, {
    method: body ? "POST" : "GET",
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
export async function signIn(email: string, password: string) {
  const response = await auth("token?grant_type=password", undefined, {
    email,
    password,
  });
  if (!response.ok) return;
  return z
    .object({
      access_token: z.string().min(1),
      expires_in: z.number().positive(),
    })
    .parse(await response.json());
}
export async function identity(token: string) {
  const response = await auth("user", token);
  if (!response.ok) return;
  return z.uuid().parse((await response.json()).id);
}
export async function signOut(token: string) {
  await auth("logout?scope=local", token, {});
}
