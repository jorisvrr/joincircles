import { createHmac } from "node:crypto";
import { z } from "zod";
import { ready, same } from "@/lib/server/config";
import { db } from "@/lib/server/database";
import { alert } from "@/lib/server/mail";
import { platform } from "@/lib/server/platform";

const reports: Record<string, string> = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.suppressed": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};
/** Only the tags we set ourselves are read. The address and subject in the report are ignored. */
const event = z.object({
  type: z.string(),
  data: z.object({
    tags: z.union([
      z.object({
        application: z.uuid(),
        kind: z.enum(["confirmation", "notification", "acceptance"]),
        round: z.string().regex(/^\d{1,3}$/),
      }),
      z.object({ member_email: z.uuid() }),
      z.object({ invitation: z.uuid() }),
    ]),
  }),
});
const reply = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Signed by Resend: an HMAC over the id, the time and the exact body, no older than five minutes. */
function signed(h: Headers, body: string) {
  const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
  const id = h.get("svix-id"),
    time = h.get("svix-timestamp");
  if (!secret.startsWith("whsec_") || !id || !time) return false;
  if (!(Math.abs(Date.now() / 1000 - Number(time)) < 300)) return false;
  const expected = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(`${id}.${time}.${body}`)
    .digest("base64");
  return (h.get("svix-signature") ?? "")
    .split(" ")
    .some((s) => s.startsWith("v1,") && same(s.slice(3), expected));
}

/** Delivery reports from the email provider. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || Infinity) > 65536) return reply(413);
  const body = await request.text();
  if (!signed(request.headers, body)) return reply(401);
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return reply(400);
  }
  const parsed = event.safeParse(raw);
  /* Alerts and summaries carry no tags, and other events are of no interest here. */
  if (!parsed.success || !reports[parsed.data.type]) return reply(200);
  if (!ready()) return reply(503);
  const tags = parsed.data.data.tags;
  try {
    if ("invitation" in tags) {
      if (platform()) await db()`select admin.invitation_email_event(${tags.invitation},${reports[parsed.data.type]})`;
      return reply(200);
    }
    if ("member_email" in tags) {
      if (platform()) await db()`select admin.email_event(${tags.member_email},${reports[parsed.data.type]})`;
      return reply(200);
    }
    const { application, kind, round } = tags;
    const [row] =
      await db()`select intake.email_event(${application},${kind},${Number(round)},${reports[parsed.data.type]}) as undelivered`;
    if (row.undelivered) await alert("undelivered", 1);
    return reply(200);
  } catch {
    /* Resend tries again later. */
    console.error("mail.report_unavailable");
    return reply(503);
  }
}
