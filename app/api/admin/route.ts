import { cookies } from "next/headers";
import { commands } from "@/lib/review";
import { blockers, environment, ready } from "@/lib/server/config";
import { allowed } from "@/lib/server/database";
import { signIn, signOut, identity } from "@/lib/server/auth";
import { execute } from "@/lib/server/review";

const headers = { "Cache-Control": "private, no-store" };
const reply = (status: number, data?: unknown) =>
  Response.json(data ?? { ok: status === 200 }, { status, headers });
export async function POST(request: Request) {
  const h = request.headers;
  if (
    h.get("content-type") !== "application/json" ||
    h.get("sec-fetch-site") !== "same-origin" ||
    !h.has("host") ||
    URL.parse(h.get("origin") ?? "")?.host !== h.get("host")
  )
    return reply(403);
  if (Number(h.get("content-length") || Infinity) > 32768) return reply(413);
  const parsed = commands.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const command = parsed.data;
  const jar = await cookies();
  const name = "circles-review";
  const settings = {
    path: "/api/admin",
    httpOnly: true,
    sameSite: "strict" as const,
    secure: environment() !== "development",
  };
  let token = jar.get(name)?.value;
  if (command.action === "logout") {
    jar.set(name, "", { ...settings, maxAge: 0 });
    if (token) await signOut(token).catch(() => {});
    return reply(200);
  }
  if (!ready()) {
    console.warn("review.closed waiting for: " + blockers().join(", "));
    return reply(503);
  }
  try {
    let session;
    if (command.action === "login") {
      if (!(await allowed(h, "login"))) return reply(429);
      session = await signIn(command.email, command.password);
      token = session?.access_token;
    }
    if (!token) return reply(401);
    const user = await identity(token);
    if (!user) return reply(401);
    const result = await execute(user, command);
    // A valid password for an account that is not an authorised reviewer: end that session.
    if (session && result.status !== 200) await signOut(token).catch(() => {});
    if (session && result.status === 200)
      jar.set(name, token, {
        ...settings,
        maxAge: Math.min(session.expires_in, 3600),
      });
    if ("file" in result && result.file)
      return new Response(result.file, {
        headers: {
          ...headers,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="applications.csv"',
        },
      });
    return reply(result.status, "data" in result ? result.data : undefined);
  } catch {
    console.error("review.unavailable");
    return reply(503);
  }
}
