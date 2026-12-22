import "server-only";
import postgres from "postgres";
import { createHash, createHmac } from "node:crypto";
import { environment, ready } from "./config";
import type { Submission } from "../application";

function connect(url: string, max: number) {
  const ca = process.env.DATABASE_CA?.replace(/\\n/g, "\n");
  return postgres(url, {
    prepare: false,
    max,
    idle_timeout: 15,
    connect_timeout: 6,
    ssl: ca ? { ca, rejectUnauthorized: true } : false,
    onnotice: () => {},
  });
}
let client: postgres.Sql | undefined;
export function db() {
  if (!ready()) throw new Error("Database unavailable");
  return (client ??= connect(process.env.DATABASE_URL!, 2));
}
let copyist: postgres.Sql | undefined;
/** The backup's own login: it can read every application and change nothing. Only for scheduled work. */
export function reader() {
  if (!ready() || !process.env.BACKUP_DATABASE_URL)
    throw new Error("Database unavailable");
  return (copyist ??= connect(process.env.BACKUP_DATABASE_URL, 1));
}
/** Adds to today's total of submissions that were turned away. Nothing about the submission is kept. */
export async function count(what: "unavailable" | "rejected" | "limited" | "conflict" | "bot") {
  await db()`select intake.count_problem(${what})`;
}
const keyed = (value: string) =>
  createHmac("sha256", process.env.RATE_SECRET!).update(value).digest("hex");
function address(headers: Headers) {
  const ip = process.env.VERCEL
    ? headers.get("x-forwarded-for")?.split(",")[0].trim()
    : "local";
  return ip || "unknown";
}
/** At most eight attempts per 15 minutes from one address, or more where people share one. */
export async function allowed(
  headers: Headers,
  action: "application" | "login" | "member" | "join" | "reset" | "invite",
  ceiling = 8,
) {
  const [row] =
    await db()`select intake.attempt(${environment()},${keyed(action + ":" + address(headers))},${ceiling}::int) as ok`;
  return row.ok === true;
}
/** The same limit for one account, however many addresses the attempts come from. */
export async function allowedFor(
  action: "account" | "code" | "member-account" | "join-account" | "reset-account" | "invite-account",
  who: string,
  ceiling: number,
) {
  const [row] =
    await db()`select intake.attempt(${environment()},${keyed(action + ":" + who)},${ceiling}::int) as ok`;
  return row.ok === true;
}
/** A short keyed code for where a request came from: enough to recognise a repeat, never the address. */
export const origins = (headers: Headers) => keyed("source:" + address(headers)).slice(0, 8);
/** An access code as it is stored: keyed, and tied to the address it was sent to. */
export const accessHash = (email: string, code: string) =>
  keyed("access:" + email.trim().toLowerCase() + ":" + code);
/** An invitation link's token as it is stored. Without the server's key it can't be turned back into a link. */
export const inviteHash = (token: string) => keyed("invite:" + token);
/** A code sent to confirm an address for one invitation: tied to that invitation and that address. */
export const claimHash = (invitation: string, email: string, code: string) =>
  keyed("claim:" + invitation + ":" + email.trim().toLowerCase() + ":" + code);
/** Writes a refusal to the audit log. The source is a short keyed code, never the address itself. */
export async function refused(
  what: "signin.refused" | "signin.limited" | "code.refused" | "access.denied",
  headers: Headers,
  who?: string,
) {
  const source = "Source " + origins(headers);
  await db()`select intake.record_refusal(${what},${who ?? null},${source})`;
}
export async function store(data: Submission) {
  const sql = db();
  const digest = createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
  const [row] =
    await sql`select intake.receive(${data.requestId},${digest},${sql.json(data.answers)},${data.formVersion},${data.noticeVersion},${data.marketing}) as stored`;
  return row.stored === true;
}
