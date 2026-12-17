import "server-only";
import { headers } from "next/headers";
import { secure } from "./platform";

/** This deployment's origin, for links Supabase Auth sends back (checked against its allow-list). */
export async function origin() {
  const configured = process.env.PLATFORM_URL;
  if (configured) return configured.replace(/\/$/, "");
  const host = (await headers()).get("host");
  return (secure() ? "https://" : "http://") + host;
}
