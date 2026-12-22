import "server-only";
import { diagnose, type Vitals } from "../problems";
import { backup } from "./backup";
import { mailGaps, upkeepGaps } from "./config";
import { db, reader } from "./database";
import { reason } from "./reason";
import { alert, contact, mail, summary, type Kind, type Person } from "./mail";
import { sendToMember } from "./member-mail";
import { eraseMember } from "./leave";
import { copyPhotos } from "./photos";
import { platform } from "./platform";
import { sendAnnouncements } from "./staff";
import { updates } from "../emails/letters";
import { site } from "../site";

export async function vitals(): Promise<Vitals> {
  const [row] = await db()`select intake.vitals() as v`;
  if (!platform()) return row.v;
  const [more] = await db()`select admin.vitals() as m`;
  return { ...row.v, platform: more.m };
}
/** What each part of the platform keeps no longer than promised. */
async function expire() {
  await db()`select intake.expire()`;
  if (!platform()) return;
  await db()`select admin.expire()`;
  for (const { id } of await db()`select id from admin.departed() id`) await eraseMember(id);
}
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Runs a task if it hasn't succeeded since `after`. One that fails is tried again on a later run. */
/** A task that returns "later" has done part of its work and goes on at the next run, without counting as failed. */
async function due(task: "backup" | "photos" | "retention" | "summary", after: Date, work: () => Promise<unknown>) {
  const [row] = await db()`select intake.claim_task(${task},${after}) as mine`;
  if (!row.mine) return;
  let ok = false;
  let why = "";
  try {
    const result = await work();
    if (result === "later") return;
    ok = result !== false;
  } catch (error) {
    why = " " + reason(error);
  }
  if (ok) await db()`select intake.finish_task(${task})`;
  else console.error(task + ".failed" + why);
}
/** The latest moment it was this hour (UTC), on any day or on a given weekday (1 is Monday). */
export function latest(hour: number, weekday?: number, now = new Date()) {
  const at = new Date(now);
  at.setUTCHours(hour, 0, 0, 0);
  while (at > now || (weekday !== undefined && at.getUTCDay() !== weekday))
    at.setUTCDate(at.getUTCDate() - 1);
  return at;
}

/** Sends emails that failed or were never started, with a growing pause between attempts. */
async function resendUnsent() {
  if (mailGaps().length) return;
  const rows = await reader()`
    select a.request_id,a."fullName",a.email,a.role,a.city,a.country,k.kind
    from intake.applications a cross join (values('confirmation'),('notification'),('acceptance')) k(kind)
    left join intake.emails e on e.application_id=a.id and e.kind=k.kind
    where (k.kind<>'acceptance' or a.status='Approved') and case
     when e.kind is null then k.kind<>'acceptance' and a.created_at between now()-interval '2 days' and now()-interval '10 minutes'
     else e.state in ('failed','sending') and e.attempts<6
      and e.updated_at between now()-interval '7 days' and now()-e.attempts*interval '30 minutes' end
    order by a.created_at limit 20`;
  for (const { request_id, kind, ...person } of rows)
    await mail(request_id as string, person as unknown as Person, [kind as Kind]);
}

/** One quiet email to members who asked for it and have something waiting; and news that is still to go. */
async function writeToMembers() {
  if (!platform() || mailGaps().length) return;
  const rows = await db()`select * from admin.claim_updates()`;
  for (const row of rows) {
    const letter = updates({ firstName: row.first_name, waiting: row.waiting, link: site.url + "/app/notifications" }, { contact: contact() });
    await sendToMember(row.member, row.address, "updates", letter, row.key);
    await pause(600);
  }
  await sendAnnouncements();
}

async function signInAnswers() {
  try {
    const response = await fetch(process.env.SUPABASE_URL + "/auth/v1/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "" },
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

/**
 * One run, every 15 minutes: check the database, sign-in and emails, and do the daily and weekly work
 * when it is due. Safe to run twice at once and safe to miss; the next run picks up what is left.
 */
export async function upkeep() {
  try {
    await vitals().catch(() => pause(5000).then(vitals));
  } catch {
    console.error("check.database_unavailable");
    await alert("database", 6);
    return false;
  }
  await due("retention", latest(2), expire);
  if (!upkeepGaps().length) {
    await due("backup", latest(2), backup);
    if (platform() && process.env.SUPABASE_SECRET_KEY) await due("photos", latest(2), copyPhotos);
  }
  try {
    if (process.env.BACKUP_DATABASE_URL) await resendUnsent();
  } catch (error) {
    console.error("emails.retry_failed " + reason(error));
  }
  try {
    await writeToMembers();
  } catch (error) {
    console.error("members.mail_failed " + reason(error));
  }
  const now = await vitals();
  const found = diagnose(now);
  for (const problem of found) await alert(problem, 24);
  if (!(await signInAnswers()) && !(await pause(5000).then(signInAnswers)))
    await alert("signin", 6);
  await due("summary", latest(7, 1), () => summary(now, found));
  await db()`select intake.finish_task('check')`;
  return true;
}
