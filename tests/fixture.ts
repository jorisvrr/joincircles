import { execFileSync } from "node:child_process";

/** Runs SQL as the local Postgres superuser, only against the disposable local Supabase stack. */
export function fixture(sql: string) {
  if (
    process.env.DATA_ENV !== "development" ||
    !process.env.DATABASE_URL?.includes("@127.0.0.1:") ||
    !process.env.TEST_PASSWORD ||
    process.env.PGHOST !== "127.0.0.1" ||
    !process.env.SUPABASE_URL?.startsWith("http://127.0.0.1:")
  )
    throw Error("Use a disposable local database");
  return execFileSync(
    "psql",
    ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", "select 1 from intake.test_fixture limit 0", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

/** A quoted SQL string literal for fabricated test values. */
export const lit = (value: string) => "'" + value.replaceAll("'", "''") + "'";

export type Sent = { to: string[]; subject: string; html: string; text: string };
/** Emails the site handed to the stand-in for the mail provider, to one address, newest first. */
export async function mailTo(to: string): Promise<Sent[]> {
  const all: Sent[] = await fetch("http://127.0.0.1:3382/emails").then((r) => r.json());
  return all.filter((e) => e.to.includes(to)).reverse();
}
/** The newest email whose subject fits, waiting a little for it. */
export async function email(to: string, subject: RegExp) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = (await mailTo(to)).find((e) => subject.test(e.subject));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw Error("No such email arrived for " + to);
}

/** A fabricated application, stored the way the intake stores one. */
export function application(name: string, email: string) {
  return fixture(`insert into intake.applications (request_id, fingerprint, "fullName", email, whatsapp, city, country, "countryCode", role,
    industries, projects, website, "workNote", instagram, linkedin, social, travel, source, referral, motivation, benefits,
    contribution, comments, form_version, notice_version)
    values (gen_random_uuid(), repeat('a', 64), ${lit(name)}, ${lit(email)}, '', 'Amsterdam', 'Netherlands', 'NL', 'Artist',
    '{Design}', 'Fabricated for a local test', '', '', '', '', '', 'Occasionally', 'Instagram', '', 'Fabricated',
    '{Private gatherings}', 'Fabricated', '', 1, '2026-12-17') returning id`).split("\n")[0];
}
