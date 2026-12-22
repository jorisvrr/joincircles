/** What monitoring can find, in words. Shared by the alert emails and the review room. */
export const problems = {
  database: {
    title: "The database can’t be reached",
    text: "Applications can’t be stored right now. Check that the Supabase project isn’t paused; its dashboard can restore it.",
  },
  submission: {
    title: "An application couldn’t be stored",
    text: "Someone tried to apply and was asked to try again. Their answers stay in their browser. Check the Supabase project and the Vercel logs.",
  },
  signin: {
    title: "Sign-in isn’t responding",
    text: "The review room may refuse everyone for now. The form isn’t affected. Check the Supabase project’s status.",
  },
  rejected: {
    title: "Several applications were refused",
    text: "The form sent answers the server didn’t accept, at least five times since yesterday. That can be a fault in the form or someone tampering. Try the form yourself.",
  },
  emails: {
    title: "Emails aren’t going out",
    text: "Sending failed several times in a row. Check the Resend dashboard for its status and daily limit. The applications themselves are stored.",
  },
  undelivered: {
    title: "An email couldn’t be delivered",
    text: "An applicant’s address refused it. The review room marks which one. Try reaching them another way.",
  },
  backup: {
    title: "The daily backup isn’t working",
    text: "There is no recent backup, although it was tried more than once. The Vercel logs say why, after “backup.failed”.",
  },
  photos: {
    title: "Photos aren’t being copied",
    text: "The encrypted copy of members’ photos hasn’t finished for a day and a half. The database backup is separate. The Vercel logs say why, after “photos.failed”.",
  },
  retention: {
    title: "Old applications weren’t deleted",
    text: "Applications older than 12 months are still stored, although the privacy notice promises their deletion.",
  },
  reports: {
    title: "A member reported something",
    text: "A report is open. Read it in the review room under Community, and decide what should happen. This reminder stops when every report is handled.",
  },
  memberEmails: {
    title: "Emails to members aren’t arriving",
    text: "Several emails to members failed or were refused since yesterday. The review room lists them under Security.",
  },
  attempts: {
    title: "Many refused sign-ins",
    text: "More than fifty sign-ins or invitation codes were refused since yesterday. Look under Security in the review room; attempts are limited automatically.",
  },
  errors: {
    title: "Pages in Circles are failing",
    text: "Members ran into errors at least ten times since yesterday. The review room lists where, under Security.",
  },
  checks: {
    title: "The automatic checks aren’t running",
    text: "The last one was over an hour ago, or there hasn’t been one yet. Look at the schedule in Vercel.",
  },
} as const;
export type Problem = keyof typeof problems;

/** `attempts` since it last succeeded, including one that is still running. */
type Task = { done: string | null; attempts: number };
/** Totals from the database. Never anything about a person. */
export type Vitals = {
  tasks: Partial<Record<"check" | "backup" | "photos" | "retention" | "summary", Task>>;
  received: number;
  waiting: number;
  expiring: number;
  overdue: number;
  unsent: number;
  undelivered: number;
  emailed: number;
  rejected: number;
  turnedAway: Partial<Record<string, number>>;
  /** The member platform, once it is switched on. */
  platform?: {
    members: number;
    joined: number;
    reports: number;
    feedback: number;
    errors: number;
    refused: number;
    unsent: number;
  };
};
const hours = (since: string | null | undefined) =>
  since ? (Date.now() - new Date(since).getTime()) / 3_600_000 : Infinity;

/** What needs attention, judged from the totals alone. */
export function diagnose(v: Vitals): Problem[] {
  const found: Problem[] = [];
  if (v.rejected >= 5) found.push("rejected");
  if (v.unsent > 0) found.push("emails");
  /* Two attempts, because the first may still be busy. */
  if (hours(v.tasks.backup?.done) > 36 && (v.tasks.backup?.attempts ?? 0) >= 2) found.push("backup");
  if (hours(v.tasks.photos?.done) > 36 && (v.tasks.photos?.attempts ?? 0) >= 4) found.push("photos");
  if (v.overdue > 0) found.push("retention");
  if ((v.platform?.reports ?? 0) > 0) found.push("reports");
  if ((v.platform?.unsent ?? 0) >= 3) found.push("memberEmails");
  if ((v.platform?.refused ?? 0) > 50) found.push("attempts");
  if ((v.platform?.errors ?? 0) >= 10) found.push("errors");
  return found;
}
/** The same, for the review room, which also notices when nothing is checking any more. */
export function inspect(v: Vitals): Problem[] {
  return [
    ...(hours(v.tasks.check?.done) > 1 ? (["checks"] as const) : []),
    ...diagnose(v),
    ...(v.undelivered > 0 ? (["undelivered"] as const) : []),
  ];
}
