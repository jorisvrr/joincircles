import "server-only";
import type postgres from "postgres";
import { db } from "./database";
import { environment, launch, mailGaps } from "./config";
import { site } from "../site";
import { problems, type Problem, type Vitals } from "../problems";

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
type Message = {
  to: string;
  subject: string;
  html: string;
  text: string;
  reply?: string;
  tags?: Record<string, string>;
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

/**
 * A first name for the greeting, or nothing. The address isn't verified yet, so nothing else the
 * applicant typed goes into this email, and a "name" that could carry a message or link is left out.
 */
export function greetingName(fullName: string) {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}'’-]{1,24}$/u.test(first) ? first : "";
}

function layout(title: string, paragraphs: string[], footer: string) {
  const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#09090b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#09090b" style="background:#09090b"><tr><td align="center" style="padding:56px 24px 48px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;text-align:left">
<tr><td style="padding-bottom:36px"><img src="${site.url}/email-orbit.png" width="44" height="44" alt="Circles" style="display:block;border:0"></td></tr>
<tr><td style="font-family:ui-serif,'New York',Georgia,'Times New Roman',serif;font-size:30px;line-height:36px;letter-spacing:-0.5px;color:#ffffff;padding-bottom:18px">${title}</td></tr>
${paragraphs.map((p) => `<tr><td style="font-family:${sans};font-size:16px;line-height:25px;color:#b4b4bb;padding-bottom:16px">${p}</td></tr>`).join("\n")}
<tr><td height="16" style="font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="border-top:1px solid #26262b;padding-top:22px;font-family:${sans};font-size:13px;line-height:20px;color:#8c8c95">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}
const linked = (href: string, label: string) =>
  `<a href="${href}" style="color:#7aa2ff;text-decoration:none">${label}</a>`;

export function confirmation(person: Person): Message {
  const name = greetingName(person.fullName);
  const title = name ? `Thank you, ${name}.` : "Thank you.";
  const body = [
    "Your application to Circles is in. A person will read it in full, and we’ll be in touch by email once there’s a decision.",
    "There’s nothing you need to do now.",
  ];
  const why = "You’re receiving this once because this address was used to apply at joincircles.vip. If that wasn’t you, reply and we’ll delete the application.";
  return {
    to: person.email,
    subject: "We’ve received your application",
    reply: process.env.PRIVACY_EMAIL,
    html: layout(escape(title), body, `${why}<br><br>${linked(site.url + "/privacy", "Privacy")} &nbsp;·&nbsp; ${linked(site.instagram.url, "Instagram")}`),
    text: [title, ...body, why, "Privacy: " + site.url + "/privacy", "Circles"].join("\n\n"),
  };
}

/** Just enough to know who it is. The answers and contact details stay in the review room. */
export function notification(person: Person): Message {
  const line = `${person.fullName} · ${person.role} · ${person.city}, ${person.country}`;
  const body = "The full application is waiting in the review room.";
  return {
    to: process.env.NOTIFY_EMAIL!,
    subject: "New Circles application",
    html: layout("A new application.", [`<span style="color:#ffffff">${escape(line)}</span>`, body], "Open the review room from your own bookmark. This email never contains its address or a sign-in link."),
    text: ["A new application.", line, body, "Open the review room from your own bookmark. This email never contains its address or a sign-in link."].join("\n\n"),
  };
}

/** Sent once, after an approval is saved. It opens nothing: accounts are made later, by hand. */
export function acceptance(person: Person): Message {
  const name = greetingName(person.fullName);
  const title = name ? `Hi ${name},` : "Hi,";
  const body = [
    "We’re pleased to let you know that your application to Circles has been approved.",
    `You’ll receive access to the private network ${launch()}, along with further details on how to get started.`,
    "We look forward to welcoming you.",
  ];
  return {
    to: person.email,
    subject: "Welcome to Circles.",
    reply: process.env.PRIVACY_EMAIL,
    html: layout(escape(title), body.map(escape), `Circles<br>${linked(site.url, site.domain)}`),
    text: [title, ...body, `Circles\n${site.domain}`].join("\n\n"),
  };
}

const own = (subject: string, title: string, paragraphs: string[]): Message => ({
  to: process.env.NOTIFY_EMAIL!,
  subject,
  html: layout(escape(title), paragraphs.map(escape), "Sent automatically by the Circles website."),
  text: [title, ...paragraphs].join("\n\n"),
});
/** Tells the founder that something needs attention, at most once per problem in the given hours. */
export async function alert(problem: Problem, hours: number) {
  if (mailGaps().length) return false;
  const { title, text } = problems[problem];
  const period = Math.floor(Date.now() / (hours * 3_600_000));
  return send(own("Circles needs attention", title + ".", [text]), `alert-${problem}-${hours}-${period}`);
}
/** Totals for the past week. Its absence on a Monday is a signal too. */
export async function summary(v: Vitals, found: Problem[]) {
  if (mailGaps().length) return false;
  const line = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const away = (v.turnedAway.rejected ?? 0) + (v.turnedAway.unavailable ?? 0);
  const last = v.tasks.backup?.done;
  const paragraphs = [
    `${line(v.received, "new application", "new applications")} in the past week. ${line(v.waiting, "is", "are")} waiting for a first look.`,
    `${line(v.emailed, "email", "emails")} sent, ${v.undelivered} not delivered. ${line(away, "submission", "submissions")} failed or refused.`,
    last
      ? `Last backup: ${new Date(last).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Amsterdam" })}.`
      : "There is no backup yet.",
    ...(v.expiring
      ? [`${line(v.expiring, "application", "applications")} will be deleted within the next month, 12 months after arriving.`]
      : []),
    ...(found.length
      ? found.map((p) => `Needs attention: ${problems[p].title}.`)
      : ["Everything is working."]),
    "This arrives every Monday. If it doesn’t, the automatic checks may have stopped.",
  ];
  return send(own("Circles this week", "This week.", paragraphs), "summary-" + new Date().toISOString().slice(0, 10));
}

const endpoint = () => {
  const test = process.env.MAIL_TEST_URL;
  return environment() === "development" && test?.startsWith("http://127.0.0.1:")
    ? test
    : "https://api.resend.com/emails";
};
async function send(message: Message, key: string) {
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

const compose = { confirmation, notification, acceptance };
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
  const ok = await send(message, `${app}-${kind}` + (round > 1 ? "-" + round : ""));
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
