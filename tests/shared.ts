import { expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { execFileSync } from "node:child_process";

export function fixture(sql: string) {
  if (
    process.env.DATA_ENV !== "development" ||
    !process.env.DATABASE_URL?.includes("@127.0.0.1:") ||
    !process.env.TEST_PASSWORD ||
    !(
      process.env.PGHOST === "127.0.0.1" ||
      process.env.PGHOST?.startsWith("/private/tmp/circles-")
    )
  )
    throw Error("Use a disposable local database");
  return execFileSync(
    "psql",
    [
      "-XAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      "select 1 from intake.test_fixture limit 0",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  ).trim();
}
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
/** Empties the test database and the stand-ins for Supabase Auth and Resend. */
export async function reset() {
  fixture(
    "truncate intake.buckets, intake.history, intake.emails, intake.audit, intake.applications, intake.tasks, intake.problems",
  );
  await fetch(services + "/reset");
}
