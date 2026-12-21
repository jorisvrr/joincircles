import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "../database.types";
import { cookieOptions, platform } from "./platform";

/** The signed-in member's client: every query runs under their own row-level security. */
export async function memberClient() {
  const config = platform();
  if (!config) throw new Error("Platform unavailable");
  const jar = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: cookieOptions(),
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list)
            jar.set(name, value, { ...options, ...cookieOptions() });
        } catch {
          // Server Components can't write cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

/**
 * The client with the secret key. Server only, and only for what the database can't do itself: creating
 * invited accounts, setting a password after a code or link, banning, deleting an account and its photos.
 * It never reads or writes the platform's tables.
 */
export function serviceClient() {
  const config = platform();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!config || !secret) throw new Error("Service unavailable");
  return createClient<Database>(config.url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
