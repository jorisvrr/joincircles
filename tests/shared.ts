import { expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { platformTables } from "../lib/backup-tables.mjs";
import { fixture } from "./fixture";

export { fixture };
/** Someone with an account on the local stack: the fictional founder, or an outsider without a role. */
export const idOf = (email = "reviewer@example.invalid") => fixture(`select id from auth.users where email='${email}'`);

export const check = async (page: Page) => {
  /* Entrances fade in; judge contrast once they have settled. */
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
};
export async function capture(page: Page, name: string) {
  if (process.env.CAPTURE)
    await page.screenshot({
      path: "docs/screenshots/" + name + ".png",
      fullPage: true,
    });
}
export const room = "/" + process.env.REVIEW_PATH;
export const services = "http://127.0.0.1:3382";
export type Sent = { key: string; refused: boolean; to: string[]; from: string; subject: string; html: string; text: string; reply_to?: string };
export const emails = async (): Promise<Sent[]> => (await fetch(services + "/emails")).json();
/** The key a phone would scan. */
export async function secret(page: Page) {
  await page.getByText("Can’t scan it?").click();
  return (await page.locator(".authenticator code").textContent())!;
}
export async function password(page: Page, email = "reviewer@example.invalid", value = process.env.TEST_PASSWORD!) {
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(value);
  await page.getByRole("button", { name: "Sign in" }).click();
}
export async function code(page: Page, value: string) {
  await page.getByLabel("One-time code").fill(value);
  await page.getByRole("button", { name: /ontinue/ }).click();
}
/**
 * The two accounts the suites sign in with, usable again. A restore brings accounts back without a
 * password and drops anyone who isn't a member, so whatever ran before may have left them like that.
 */
export async function accounts() {
  const auth = process.env.SUPABASE_URL + "/auth/v1/admin/users";
  const headers = { apikey: process.env.SUPABASE_SECRET_KEY!, "Content-Type": "application/json" };
  for (const email of ["reviewer@example.invalid", "outsider@example.invalid"]) {
    const id = idOf(email);
    const answer = await fetch(id ? `${auth}/${id}` : auth, {
      method: id ? "PUT" : "POST",
      headers,
      body: JSON.stringify({ email, password: process.env.TEST_PASSWORD, email_confirm: true }),
    });
    if (!answer.ok) throw new Error(`Test account not ready (${answer.status}).`);
  }
}
/** Empties what applications left behind and what monitoring looks at, and forgets the authenticator apps and the kept emails. */
export async function reset() {
  fixture(
    "truncate intake.buckets, intake.history, intake.emails, intake.audit, intake.applications, intake.tasks, intake.problems; delete from auth.mfa_factors; delete from auth.sessions; delete from public.reports; truncate admin.emails, admin.errors, admin.auth_events",
  );
  await accounts();
  await fetch(services + "/reset");
}

const kept = ["applications", "history", "emails", "audit", "problems", "admins"].map((t) => "intake." + t);
/** Every row a backup holds, as text, to compare before and after. */
export const everything = () =>
  fixture(
    [...kept, ...platformTables, "admin.accounts()"]
      .map((t) => `select '${t.replace("'", "")}', coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from ${t} t`)
      .join(";"),
  );
/** Loses everything: applications, members and accounts. What the migrations made stays. */
export const disaster = () =>
  fixture(`truncate intake.history, intake.emails, intake.audit, intake.applications, intake.problems, intake.admins restart identity;
    truncate public.members, public.announcements, admin.staff, admin.actions, admin.auth_events, admin.emails, admin.access_codes cascade;
    delete from auth.users`);
/** Every photo in Storage, as bucket/member/file. */
export const storedPhotos = () => fixture("select bucket_id || '/' || name from storage.objects order by 1").split("\n").filter(Boolean);
/** Loses every photo too, the way a lost project would: through Storage, so the files go as well. */
export async function losePhotos() {
  for (const bucket of ["avatars", "media", "chat", "feedback"]) {
    const names = fixture(`select name from storage.objects where bucket_id = '${bucket}'`).split("\n").filter(Boolean);
    if (!names.length) continue;
    const answer = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + process.env.SUPABASE_SECRET_KEY, apikey: process.env.SUPABASE_SECRET_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: names }),
    });
    if (!answer.ok) throw new Error(`Storage kept the photos (${answer.status}).`);
  }
}
/** The founder's own command, as written in docs/BACKEND.md. */
export const rescue = (command: "check" | "restore" | "photos", file: string, env: Record<string, string> = {}) =>
  execFileSync("node", ["scripts/backup.mjs", command, file], {
    encoding: "utf8",
    stdio: "pipe",
    env: {
      ...process.env,
      RESTORE_DATABASE_URL: `postgres://${process.env.PGUSER}:${process.env.PGPASSWORD}@127.0.0.1:${process.env.PGPORT}/postgres`,
      ...env,
    },
  });
