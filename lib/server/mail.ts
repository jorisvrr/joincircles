import "server-only";
import type postgres from "postgres";
import { db } from "./database";
import { environment, launch, mailGaps } from "./config";
import type { Email } from "../emails/design";
import * as letters from "../emails/letters";
import type { Problem, Vitals } from "../problems";

/**
 * The emails about an application: a confirmation to the applicant, a short note to the founder and,
 * once an approval is saved, an acceptance. Sent through Resend's API after the database has the
 * application or the decision, so a mail problem never costs either. The outcome is kept per email;
 * the review room shows it and can send again. Below them, the alerts and the weekly summary.
 */
export type Kind = "confirmation" | "notification" | "acceptance";
export type Person = {
  fullName: string;
  email: string;
  role: string;
  city: string;
  country: string;
};
type Message = Email & { to: string; reply?: string; tags?: Record<string, string> };

/** The address in "Circles <hello@…>": where the emails come from is also where they can be answered. */
export const contact = () => process.env.MAIL_FROM?.match(/<(.+)>$/)?.[1];
/** Who gets which letter. The words and the design are in lib/emails. */
const compose: Record<Kind, (person: Person) => Message> = {
  confirmation: (person) => ({
    ...letters.confirmation(person, { contact: contact() }),
    to: person.email,
    reply: process.env.PRIVACY_EMAIL,
  }),
  acceptance: (person) => ({
    ...letters.acceptance(person, launch(), { contact: contact() }),
    to: person.email,
    reply: process.env.PRIVACY_EMAIL,
  }),
  notification: (person) => ({ ...letters.notification(person), to: process.env.NOTIFY_EMAIL! }),
};
/** Tells the founder that something needs attention, at most once per problem in the given hours. */
export async function alert(problem: Problem, hours: number) {
  if (mailGaps().length) return false;
  const period = Math.floor(Date.now() / (hours * 3_600_000));
  return post(
    { ...letters.alert(problem), to: process.env.NOTIFY_EMAIL! },
    `alert-${problem}-${hours}-${period}`,
  );
}
/** Totals for the past week. Its absence on a Monday is a signal too. */
export async function summary(v: Vitals, found: Problem[]) {
  if (mailGaps().length) return false;
  return post(
    { ...letters.summary(v, found), to: process.env.NOTIFY_EMAIL! },
    "summary-" + new Date().toISOString().slice(0, 10),
  );
}

const endpoint = () => {
  const test = process.env.MAIL_TEST_URL;
  return environment() === "development" && test?.startsWith("http://127.0.0.1:")
    ? test
    : "https://api.resend.com/emails";
};
export async function post(message: Message, key: string) {
  try {
    const response = await fetch(endpoint(), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
        /* A repeat within a day is recognised by the provider and not delivered again. */
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.reply ? { reply_to: message.reply } : {}),
        ...(message.tags
          ? { tags: Object.entries(message.tags).map(([name, value]) => ({ name, value })) }
          : {}),
      }),
    });
    if (!response.ok) console.error("mail.refused " + response.status);
    return response.ok;
  } catch {
    console.error("mail.unavailable");
    return false;
  }
}

export type Outcome = "sent" | "failed" | "already" | "off";

/**
 * Reserves an email so that it is sent once, whoever asks and however often. Inside a transaction
 * the reservation is saved together with the decision; if the server stops before sending, the
 * regular check finds it and sends it then.
 */
export async function claim(sql: postgres.Sql | postgres.TransactionSql, requestId: string, kind: Kind) {
  const [{ id }] = await sql`select intake.claim_email(${requestId},${kind}) as id`;
  if (!id) return;
  const [{ round }] = await sql`select intake.email_round(${id},${kind}) as round`;
  return { id: id as string, round: round as number };
}
/** Sends one email that was claimed in the database, and notes how it went. */
export async function deliver(app: string, kind: Kind, round: number, person: Person): Promise<Outcome> {
  const message = compose[kind](person);
  message.tags = { application: app, kind, round: String(round) };
  const ok = await post(message, `${app}-${kind}` + (round > 1 ? "-" + round : ""));
  await db()`select intake.email_result(${app},${kind},${ok})`;
  return ok ? "sent" : "failed";
}
/** Sends whichever of these emails hasn't gone yet. Safe to call again for the same application. */
export async function mail(requestId: string, person: Person, kinds: Kind[]) {
  if (mailGaps().length) return kinds.map((): Outcome => "off");
  return Promise.all(
    kinds.map(async (kind): Promise<Outcome> => {
      const mine = await claim(db(), requestId, kind);
      return mine ? deliver(mine.id, kind, mine.round, person) : "already";
    }),
  );
}
