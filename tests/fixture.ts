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

/** The newest link Supabase Auth emailed to this address, from the local Mailpit inbox. */
export async function emailedLink(to: string, after: number) {
  const mailpit = "http://127.0.0.1:54324";
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) => r.json());
    const latest = (search.messages ?? []).find((m: { Created: string }) => new Date(m.Created).getTime() >= after - 2000);
    if (latest) {
      const message = await fetch(`${mailpit}/api/v1/message/${latest.ID}`).then((r) => r.json());
      const link = String(message.HTML ?? message.Text).match(/href="([^"]+\/auth\/v1\/verify[^"]+)"/)?.[1];
      if (link) return link.replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw Error("No email arrived for " + to);
}

/** A fabricated application, stored the way the intake stores one. */
export function application(name: string, email: string) {
  return fixture(`insert into intake.applications (request_id, fingerprint, "fullName", email, whatsapp, city, country, role,
    industries, projects, website, "workNote", instagram, linkedin, social, travel, source, referral, motivation, benefits,
    contribution, comments, form_version, notice_version)
    values (gen_random_uuid(), repeat('a', 64), ${lit(name)}, ${lit(email)}, '', 'Amsterdam', 'Netherlands', 'Artist',
    '{Design}', 'Fabricated for a local test', '', '', '', '', '', 'Occasionally', 'Instagram', '', 'Fabricated',
    '{Private gatherings}', 'Fabricated', '', 1, '2026-12-17') returning id`).split("\n")[0];
}
