import { site } from "../site";
import { problems, type Problem, type Vitals } from "../problems";
import { action, facts, heading, letter, paragraph, statement, type Letter } from "./design";

/** Every email Circles sends, or will send. Nothing here sends anything. */
type Options = Pick<Letter, "contact" | "images">;
type Applicant = { fullName: string; role: string; city: string; country: string };

/**
 * A first name for the greeting, or nothing. The address isn't verified yet, so nothing else the
 * applicant typed goes into their email, and a "name" that could carry a message or link is left out.
 */
export function greetingName(fullName: string) {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}'’-]{1,24}$/u.test(first) ? first : "";
}
const greeting = (fullName: string) => {
  const name = greetingName(fullName);
  return paragraph(name ? `Hi ${name},` : "Hi,");
};
/** "in early 2027" reads well in a sentence; on its own it is "Early 2027". */
export const moment = (timeframe: string) =>
  timeframe.replace(/^(in|on|from|by) (?=\S)/i, "").replace(/^./u, (c) => c.toUpperCase());

export function confirmation(person: Pick<Applicant, "fullName">, options: Options = {}) {
  const name = greetingName(person.fullName);
  return letter({
    ...options,
    subject: "We’ve received your application",
    preview: "A person will read it in full. There’s nothing you need to do now.",
    parts: [
      heading(name ? `Thank you, ${name}.` : "Thank you."),
      paragraph("Your application to Circles has arrived. A person will read it in full, and we’ll write to you once there’s a decision."),
      paragraph("There’s nothing you need to do now."),
    ],
    note: {
      text: "This address was used to apply at joincircles.vip. If that wasn’t you, reply and we’ll delete the application.",
      link: { label: "Privacy", href: site.url + "/privacy" },
    },
  });
}

/** Sent once, after an approval is saved. No button: there is nothing to open yet. */
export function acceptance(person: Pick<Applicant, "fullName">, timeframe: string, options: Options = {}) {
  return letter({
    ...options,
    occasion: true,
    subject: "Welcome to Circles.",
    preview: `Your application has been approved. Access opens ${timeframe}.`,
    parts: [
      heading("You’re in."),
      greeting(person.fullName),
      paragraph("We’re pleased to let you know that your application to Circles has been approved."),
      statement("Your access opens", moment(timeframe)),
      paragraph("We’ll write to you then with everything you need to get started. Until that day, there’s nothing you need to do."),
      paragraph("We look forward to welcoming you."),
    ],
  });
}

/** An invitation with a code for one person, once. `early` while Circles isn't open to every member yet. */
export function access(
  person: Pick<Applicant, "fullName"> & { link: string; code: string; until: string; early?: boolean },
  options: Options = {},
) {
  return letter({
    ...options,
    occasion: true,
    subject: person.early ? "Your early access to Circles" : "Your access to Circles",
    preview: "Your place is ready.",
    parts: [
      heading("Come in."),
      greeting(person.fullName),
      paragraph(
        person.early
          ? "You’re among the first members we’re inviting into Circles, and for the coming weeks we’re shaping it together with you. Setting up takes about five minutes. Use the code below the first time you enter. It works once and is meant only for you."
          : "Circles is open, and your place is ready. Use the code below the first time you enter. It works once and is meant only for you.",
      ),
      facts([["Access code", person.code], ["Valid until", person.until]]),
      action("Enter Circles", person.link),
      ...(person.early
        ? [paragraph("Circles works best on your phone: open the link there, then add it to your Home Screen (in Safari: Share, Add to Home Screen). What you notice, good or bad, you can tell us in Circles under Account, Give feedback.")]
        : []),
    ],
    note: { text: "We’ll never ask you for this code. If you didn’t expect this email, reply and let us know." },
  });
}
/** A personal invitation link, emailed from the review room. */
export function invitation(person: { fullName: string; link: string; until: string; early?: boolean }, options: Options = {}) {
  return letter({
    ...options,
    occasion: true,
    subject: "You’re invited to Circles",
    preview: "A personal invitation, meant only for you.",
    parts: [
      heading("You’re invited."),
      greeting(person.fullName),
      paragraph(
        person.early
          ? "You’ve been personally invited to join Circles, a private network for people building, creating and connecting across industries. You’re among the first members, and for the coming weeks we’re shaping it together with you. Setting up takes about five minutes."
          : "You’ve been personally invited to join Circles, a private network for people building, creating and connecting across industries. Setting up takes about five minutes.",
      ),
      facts([["Valid until", person.until]]),
      action("Accept invitation", person.link),
      paragraph("The link works once and is meant only for you. Circles works best on your phone: open it there, then add Circles to your Home Screen (in Safari: Share, Add to Home Screen)."),
    ],
    note: { text: "If you didn’t expect this email, reply and let us know." },
  });
}
/** The code that confirms an address when someone accepts an invitation. */
export function invitationCode(person: { code: string; minutes: number }, options: Options = {}) {
  return letter({
    ...options,
    subject: `${person.code} is your Circles code`,
    preview: `It works for ${person.minutes} minutes.`,
    parts: [
      heading("Your code."),
      paragraph(`Enter this code to confirm your email address and accept your invitation. It works for ${person.minutes} minutes.`),
      facts([["Code", person.code]]),
    ],
    note: { text: "We’ll never ask you for this code. If you didn’t try to join Circles, ignore this email." },
  });
}
/** Once, when someone has set up their profile. */
export function welcome(person: Pick<Applicant, "fullName"> & { number: string; link: string }, options: Options = {}) {
  return letter({
    ...options,
    subject: "Your membership is active",
    preview: "You’re a member of Circles.",
    parts: [
      heading("Good to have you."),
      greeting(person.fullName),
      paragraph("Your profile is ready and your membership is active. You decide what other members see, and you can change it whenever you like."),
      facts([["Membership", person.number]]),
      action("Open Circles", person.link),
    ],
    note: { text: "Something unclear, or not working? Tell us in Circles under Account, or reply to this email." },
  });
}
/** A member asked for a new password. */
export function newPassword(person: { link: string; minutes: number }, options: Options = {}) {
  return letter({
    ...options,
    subject: "Choose a new password",
    preview: `This link works once, for ${person.minutes} minutes.`,
    parts: [
      heading("A new password."),
      paragraph(`Someone, hopefully you, asked to change the password of your Circles account. The link works once, for ${person.minutes} minutes.`),
      action("Choose a new password", person.link),
    ],
    note: { text: "If this wasn’t you, ignore this email. Your password stays as it is." },
  });
}
export function passwordChanged(options: Options = {}) {
  return letter({
    ...options,
    subject: "Your password was changed",
    preview: "Other devices have been signed out.",
    parts: [
      heading("Password changed."),
      paragraph("The password of your Circles account was just changed. Every other device has been signed out."),
      paragraph("If this was you, there’s nothing you need to do. If it wasn’t, reply to this email straight away."),
    ],
  });
}
/** News from Circles, written by the founder. Plain words only: links in it aren’t made clickable. */
export function announcement(person: { title: string; body: string; link: string }, options: Options = {}) {
  return letter({
    ...options,
    subject: person.title.length < 50 ? person.title : "News from Circles",
    preview: person.body.replace(/\s+/g, " ").slice(0, 90),
    parts: [
      heading(person.title),
      ...person.body.split(/\n\s*\n/).map((p) => paragraph(p.replace(/\s+/g, " ").trim())).filter((p) => p.text),
      action("Open Circles", person.link),
    ],
    note: { text: "You receive this as a member of Circles. You can turn off news in your notification settings." },
  });
}
/** At most one a day, and only for members who asked for it. Never says who or what about. */
export function updates(person: { firstName: string; waiting: number; link: string }, options: Options = {}) {
  const what = person.waiting === 1 ? "One thing is waiting for you in Circles." : `${person.waiting} things are waiting for you in Circles.`;
  return letter({
    ...options,
    subject: "Something is waiting for you",
    preview: what,
    parts: [heading("While you were away."), greeting(person.firstName), paragraph(what), action("Open Circles", person.link)],
    note: { text: "You asked for these emails. You can turn them off in your notification settings." },
  });
}

/** To the founder: just enough to know who it is. Answers and contact details stay in the review room. */
export function notification(person: Applicant, options: Options = {}) {
  return letter({
    ...options,
    subject: "New Circles application",
    preview: "Waiting in the review room.",
    parts: [
      heading("A new application."),
      facts([["Name", person.fullName], ["Role", person.role], ["Based in", `${person.city}, ${person.country}`]]),
      paragraph("The full application is waiting in the review room."),
    ],
    note: { text: "Open the review room from your own bookmark. This email never contains its address or a sign-in link." },
  });
}
export function alert(problem: Problem, options: Options = {}) {
  const { title, text } = problems[problem];
  return letter({
    ...options,
    subject: "Circles needs attention",
    preview: title + ".",
    parts: [heading(title + "."), paragraph(text)],
    note: { text: "Sent automatically by the Circles website." },
  });
}
export function summary(v: Vitals, found: Problem[], options: Options = {}) {
  const away = (v.turnedAway.rejected ?? 0) + (v.turnedAway.unavailable ?? 0);
  const last = v.tasks.backup?.done;
  return letter({
    ...options,
    subject: "Circles this week",
    preview: found.length ? "Something needs attention." : "Everything is working.",
    parts: [
      heading("This week."),
      paragraph(found.length ? found.map((p) => `Needs attention: ${problems[p].title}.`).join(" ") : "Everything is working."),
      facts([
        ["New applications", String(v.received)],
        ["Waiting for a first look", String(v.waiting)],
        ["Emails sent", `${v.emailed}, of which ${v.undelivered} not delivered`],
        ["Submissions refused", String(away)],
        ["Last backup", last ? new Date(last).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Amsterdam" }) : "None yet"],
        ...(v.platform
          ? ([
              ["Members", `${v.platform.members}, of which ${v.platform.joined} new`],
              ["Reports and feedback to look at", `${v.platform.reports} and ${v.platform.feedback}`],
            ] as [string, string][])
          : []),
        ...(v.expiring ? ([["Deleted within a month", `${v.expiring}, 12 months after arriving`]] as [string, string][]) : []),
      ]),
    ],
    note: { text: "This arrives every Monday. If it doesn’t, the automatic checks may have stopped." },
  });
}
