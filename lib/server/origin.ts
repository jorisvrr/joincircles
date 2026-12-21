import "server-only";
import { headers } from "next/headers";
import { environment } from "./config";
import { site } from "../site";

/**
 * Where links in emails go. In production that is always the real address, whatever host a request
 * claims to be for; previews and local runs use their own.
 */
export async function origin() {
  if (environment() === "production") return site.url;
  if (environment() === "preview" && process.env.VERCEL_URL)
    return "https://" + (process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL);
  const host = (await headers()).get("host") ?? "127.0.0.1:3381";
  return "http://" + (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ? host : "127.0.0.1:3381");
}
