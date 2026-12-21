import { commands, isStaffCommand } from "@/lib/review";
import { blockers, isRoom, ready } from "@/lib/server/config";
import { allowed, allowedFor, refused } from "@/lib/server/database";
import { enroll, identity, signIn, signOut, verify } from "@/lib/server/auth";
import { accessOf, execute, resend, started } from "@/lib/server/review";
import { runStaff } from "@/lib/server/staff";
import {
  dropSession,
  keepSession,
  readSession,
  stage,
} from "@/lib/server/session";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};
const reply = (status: number, data?: unknown) =>
  Response.json(data ?? { ok: status === 200 }, { status, headers });

/**
 * Every administrative command. In order: this address, this site's own page, a well-formed command,
 * a live Supabase session, the database's lists of reviewers and staff, a one-time code, and then the
 * same list once more inside the database transaction that runs the command.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ room: string }> },
) {
  if (!isRoom((await params).room)) return new Response(null, { status: 404 });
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
  const token = await readSession();
  if (command.action === "logout") {
    await dropSession();
    if (token) await signOut(token).catch(() => {});
    return reply(200);
  }
  if (!ready()) {
    console.warn("review.closed waiting for: " + blockers().join(", "));
    return reply(503);
  }
  try {
    if (command.action === "login") {
      const email = command.email.toLowerCase();
      if (
        !(await allowed(h, "login")) ||
        !(await allowedFor("account", email, 25))
      ) {
        await refused("signin.limited", h);
        return reply(429);
      }
      const fresh = await signIn(email, command.password);
      const user = fresh && (await identity(fresh));
      if (!fresh || !user || !(await accessOf(user.id))) {
        /* A correct password for someone who has no business here gets the same answer as a wrong one. */
        if (fresh) await signOut(fresh).catch(() => {});
        await refused(user ? "access.denied" : "signin.refused", h, user ? user.id : undefined);
        return reply(401);
      }
      if (token) await signOut(token).catch(() => {});
      await keepSession(fresh, user.expires);
      return reply(200, { stage: stage(user) });
    }

    const user = token ? await identity(token) : undefined;
    if (!token || !user) {
      if (token) await dropSession();
      return reply(401);
    }
    const access = await accessOf(user.id);
    if (!access) {
      await refused("access.denied", h, user.id);
      await dropSession();
      await signOut(token).catch(() => {});
      return reply(401);
    }
    const at = stage(user);
    if (command.action === "enroll")
      return at === "enroll"
        ? reply(200, await enroll(token, user.unconfirmed))
        : reply(403);
    if (command.action === "verify") {
      if (at === "ready") return reply(200);
      const factor = user.factor ?? user.unconfirmed[0];
      if (!factor) return reply(409);
      if (!(await allowedFor("code", user.id, 8))) {
        await refused("signin.limited", h, user.id);
        return reply(429);
      }
      const fresh = await verify(token, factor, command.code);
      const now = fresh && (await identity(fresh));
      if (!now || now.id !== user.id || stage(now) !== "ready") {
        await refused("code.refused", h, user.id);
        return reply(400);
      }
      await keepSession(fresh, now.expires);
      await started(user.id, access, at === "enroll");
      return reply(200, { stage: "ready" });
    }
    /* Everything else needs the one-time code as well as the password. */
    if (at !== "ready") return reply(401);
    if (!isStaffCommand(command) && !access.reviewer) return reply(403);
    const result = isStaffCommand(command)
      ? await runStaff(user.id, command)
      : command.action === "resend"
        ? await resend(user.id, command.id, command.kind)
        : await execute(user.id, command);
    if (result.status === 403) await refused("access.denied", h, user.id);
    await keepSession(token, user.expires);
    if ("file" in result && typeof result.file === "string")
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
