import { type NextRequest, NextResponse } from "next/server";
import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { safeNext } from "@/lib/platform";
import { origin } from "@/lib/server/origin";

/** PKCE links from Supabase's default email templates (password recovery). */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  // Next may report its own bind address in request.url; redirect on the host the member used.
  const base = await origin();
  const failed = new URL("/sign-in?link=expired", base);
  if (!platform() || !code || code.length > 200) return NextResponse.redirect(failed);
  const supabase = await memberClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return NextResponse.redirect(
    error ? failed : new URL(safeNext(params.get("next"), "/app/today"), base),
  );
}
