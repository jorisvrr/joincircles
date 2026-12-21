import { type NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { safeNext } from "@/lib/platform";
import { origin } from "@/lib/server/origin";

const types = new Set<EmailOtpType>(["invite", "recovery", "email", "email_change"]);

/** Invitation and recovery links: verify the one-time token, which starts a session. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const token_hash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const next = safeNext(params.get("next"), type === "recovery" ? "/app/account/password" : "/activate");
  // Next may report its own bind address in request.url; redirect on the host the member used.
  const base = await origin();
  const failed = new URL("/sign-in?link=expired", base);
  if (!platform() || !token_hash || !type || !types.has(type) || token_hash.length > 200)
    return NextResponse.redirect(failed);
  const supabase = await memberClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });
  return NextResponse.redirect(error ? failed : new URL(next, base));
}
