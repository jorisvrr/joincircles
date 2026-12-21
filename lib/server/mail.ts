import "server-only";
import { db } from "./database";
import { environment, mailGaps } from "./config";
import { site } from "../site";

/**
 * The two emails about an application: a confirmation to the applicant and a short alert to the
 * founder. Sent through Resend's API after the application is stored, so a mail problem never costs
 * an application. The outcome is kept per email; the review room shows it and can try again.
 */
type Person = {
  fullName: string;
  email: string;
  role: string;
  city: string;
  country: string;
};
type Message = { to: string; subject: string; html: string; text: string; reply?: string };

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
      }),
    });
    if (!response.ok) console.error("mail.refused " + response.status);
    return response.ok;
  } catch {
    console.error("mail.unavailable");
    return false;
  }
}

/** Sends whichever of the emails hasn't gone yet. Safe to call again for the same application. */
export async function mail(
  requestId: string,
  person: Person,
  kinds: ("confirmation" | "notification")[] = ["confirmation", "notification"],
) {
  if (mailGaps().length) return false;
  const results = await Promise.all(
    kinds.map(async (kind) => {
      const [row] = await db()`select intake.claim_email(${requestId},${kind}) as id`;
      if (!row.id) return true;
      const message = kind === "confirmation" ? confirmation(person) : notification(person);
      const ok = await send(message, `${row.id}-${kind}`);
      await db()`select intake.email_result(${row.id},${kind},${ok})`;
      return ok;
    }),
  );
  return results.every(Boolean);
}
