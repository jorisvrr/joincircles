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
export async function allowed(
  headers: Headers,
  action: "application" | "login",
) {
  const ip = process.env.VERCEL
    ? headers.get("x-forwarded-for")?.split(",")[0].trim()
    : "local";
  const key = createHmac("sha256", process.env.RATE_SECRET!)
    .update(action + ":" + (ip || "unknown"))
    .digest("hex");
  const [row] =
    await db()`select intake.attempt(${environment()},${key}) as ok`;
  return row.ok === true;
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
