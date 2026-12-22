import "server-only";
import { db } from "./database";
import { mailGaps } from "./config";
import { post } from "./mail";
import type { Email } from "../emails/design";

/**
 * Emails to members. Each is written down first and carries its reference, so delivery reports find
 * their way back, and the same email about the same thing is never sent twice.
 */
export type MemberEmail = "access" | "welcome" | "password" | "security" | "announcement" | "updates";
export type Sent = "sent" | "failed" | "off" | "already";

export async function sendToMember(
  member: string,
  to: string,
  kind: MemberEmail,
  email: Email,
  about = "",
): Promise<Sent> {
  if (mailGaps().length) return "off";
  const [row] = await db()`select admin.queue_email(${member},${kind},${about}) as id`;
  if (!row.id) return "already";
  const ok = await post({ ...email, to, reply: process.env.PRIVACY_EMAIL, tags: { member_email: row.id } }, "member-" + row.id);
  await db()`select admin.email_result(${row.id},${ok})`;
  return ok ? "sent" : "failed";
}
