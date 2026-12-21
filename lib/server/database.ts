import "server-only";
import postgres from "postgres";
import { createHash, createHmac } from "node:crypto";
import { environment, ready } from "./config";
import type { Submission } from "../application";

let client: postgres.Sql | undefined;
export function db() {
  if (!ready()) throw new Error("Database unavailable");
  const ca = process.env.DATABASE_CA?.replace(/\\n/g, "\n");
  return (client ??= postgres(process.env.DATABASE_URL!, {
    prepare: false,
    max: 2,
    idle_timeout: 15,
    connect_timeout: 6,
    ssl: ca ? { ca, rejectUnauthorized: true } : false,
    onnotice: () => {},
  }));
}
const keyed = (value: string) =>
  createHmac("sha256", process.env.RATE_SECRET!).update(value).digest("hex");
function address(headers: Headers) {
  const ip = process.env.VERCEL
    ? headers.get("x-forwarded-for")?.split(",")[0].trim()
    : "local";
  return ip || "unknown";
}
/** At most eight attempts per 15 minutes from one address. */
export async function allowed(
  headers: Headers,
  action: "application" | "login",
) {
  const [row] =
    await db()`select intake.attempt(${environment()},${keyed(action + ":" + address(headers))}) as ok`;
  return row.ok === true;
}
/** The same limit for one account, however many addresses the attempts come from. */
export async function allowedFor(
  action: "account" | "code",
  who: string,
  ceiling: number,
) {
  const [row] =
    await db()`select intake.attempt(${environment()},${keyed(action + ":" + who)},${ceiling}::int) as ok`;
  return row.ok === true;
}
/** Writes a refusal to the audit log. The source is a short keyed code, never the address itself. */
export async function refused(
  what: "signin.refused" | "signin.limited" | "code.refused" | "access.denied",
  headers: Headers,
  who?: string,
) {
  const source = "Source " + keyed("source:" + address(headers)).slice(0, 8);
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
