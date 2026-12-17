import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import postgres from "postgres";
import { example } from "./example";
import { execFileSync } from "node:child_process";

function fixture(sql: string) {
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
const check = async (page: Page) => {
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
};
async function capture(page: Page, name: string) {
  if (process.env.CAPTURE)
    await page.screenshot({
      path: "docs/screenshots/" + name + ".png",
      fullPage: true,
    });
}
test.beforeEach(() => {
  fixture("truncate intake.buckets, intake.history, intake.applications");
});
test("responsive landing and keyboard access", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading")).toBeVisible();
  await check(page);
  await capture(page, info.project.name + "-home");
  expect(
    await page
      .locator(".ring")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
  for (const [width, height] of [
    [320, 568],
    [430, 932],
    [375, 643],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.querySelector("main a")!.getBoundingClientRect().bottom <=
          innerHeight,
      ),
    ).toBe(true);
  }
  if (info.project.name === "chrome") {
    await page.keyboard.press("Tab");
    await expect(page.getByText("Apply now")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Begin application")).toBeVisible();
  }
});
test("application, validation, recovery and private review", async ({
  page,
}, info) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const next = () => page.locator(".actions button").click();
  const choose = (s: string) => page.getByText(s, { exact: true }).click();
  const write = async (v: string) => {
    await page.locator("textarea").fill(v);
    await next();
  };
  await page.goto("/apply");
  await check(page);
  await capture(page, info.project.name + "-intro");
  await button("Begin application");
  await next();
  await expect(page.locator("main [role=alert]")).toBeVisible();
  await choose("Creative or designer");
  await check(page);
  await capture(page, info.project.name + "-question");
  await next();
  await choose("Design");
  await choose("Music");
  await next();
  await write("Making a typeface");
  await next();
  await page.locator("#fullName").fill("River Example");
  await next();
  await button("Back");
  await expect(page.locator("#fullName")).toHaveValue("River Example");
  await page.reload();
  await expect(page.locator("#fullName")).toHaveValue("River Example");
  await next();
  await next();
  await page.locator("#city").fill("Delft");
  await page.locator("#country").fill("Netherlands");
  await next();
  await choose("Frequently");
  await next();
  await choose("Referred by someone");
  await page.locator("#referral").fill("FIRST");
  await choose("Instagram");
  await expect(page.locator("#referral")).toHaveCount(0);
  await choose("Referred by someone");
  await expect(page.locator("#referral")).toHaveValue("");
  await page.locator("#referral").fill("EXAMPLE");
  await next();
  await write("Meet type designers");
  await choose("Private gatherings");
  await next();
  await write("Printing knowledge");
  await expect(page.locator("#email")).toHaveAttribute("autocomplete", "email");
  await expect(page.locator("#whatsapp")).toHaveAttribute(
    "autocomplete",
    "tel",
  );
  await page.setViewportSize({ width: 390, height: 460 });
  await page.locator("#email").focus();
  await page.locator("#email").fill("bad");
  await next();
  await expect(page.locator("main [role=alert]")).toBeVisible();
  await page.setViewportSize(info.project.use.viewport!);
  await page.locator("#email").fill("river@example.invalid");
  await page.locator("#whatsapp").fill("+31 6 00000000");
  await next();
  await write("=1+1");
  await page.locator(".review button").filter({ hasText: "Full name" }).click();
  await page.locator("#fullName").fill("Rowan Example");
  await next();
  await expect(page.getByText("Rowan Example")).toBeVisible();
  await next();
  await expect(page.locator("main [role=alert]")).toBeVisible();
  await page.getByText("I’ve read", { exact: false }).click();
  await check(page);
  await capture(page, info.project.name + "-review");
  await page.route("**/api/applications", (route) => route.abort(), {
    times: 1,
  });
  await next();
  await expect(page.locator("main [role=alert]")).toContainText(
    "couldn’t confirm",
  );
  fixture(
    "revoke execute on function intake.receive(uuid,text,jsonb,integer,text,boolean) from circles_web",
  );
  try {
    const response = page.waitForResponse("**/api/applications");
    await next();
    expect((await response).status()).toBe(503);
    await expect(page.locator("main [role=alert]")).toContainText(
      "couldn’t confirm",
    );
    expect(fixture("select count(*) from intake.applications")).toBe("0");
  } finally {
    fixture(
      "grant execute on function intake.receive(uuid,text,jsonb,integer,text,boolean) to circles_web",
    );
  }
  await next();
  await expect(page.getByText("Application received.")).toBeVisible();
  await capture(page, info.project.name + "-received");
  expect(fixture("select email from intake.applications")).toBe(
    "river@example.invalid",
  );
  await page.goto("/admin");
  await expect(page.getByText("Sign in")).toBeEnabled();
  async function login(email: string) {
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(process.env.TEST_PASSWORD!);
    await button("Sign in");
  }
  await login("outsider@example.invalid");
  await expect(page.locator("main [role=alert]")).toHaveText("Access denied.");
  await login("reviewer@example.invalid");
  await expect(page.getByText("Rowan Example")).toBeVisible();
  await page.getByLabel("industry", { exact: true }).selectOption("Design");
  await page
    .getByLabel("role", { exact: true })
    .selectOption("Creative or designer");
  await page.getByLabel("City or country").fill("Delft");
  await page
    .getByLabel("source", { exact: true })
    .selectOption("Referred by someone");
  await page.getByLabel("status", { exact: true }).selectOption("Received");
  await button("Filter");
  await choose("Interests");
  await expect(page.getByText("Private gatherings · 1")).toBeVisible();
  await page.getByLabel("Name or email").fill("No match");
  await button("Filter");
  await expect(page.getByText("0 applications")).toBeVisible();
  await button("Clear filters");
  await choose("Rowan Example");
  await page.getByLabel("Review status").selectOption("Waitlisted");
  await page.getByLabel("Private note").fill("Follow up in spring");
  await button("Save review");
  await expect(
    page.getByText("Follow up in spring", { exact: true }),
  ).toBeVisible();
  await button("‹ Back to applications");
  await expect(page.getByText("Waitlisted").last()).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Export CSV");
  const file = await (await download).path();
  const { readFileSync } = await import("node:fs");
  const csv = readFileSync(file, "utf8");
  expect(csv).toContain('"\t=1+1"');
  expect(csv).not.toContain("Follow up");
  await choose("Rowan Example");
  await choose("Delete application");
  await page.locator("details input").fill("DELETE");
  await button("Delete permanently");
  await expect(page.getByText("0 applications")).toBeVisible();
  expect(fixture("select count(*) from intake.history")).toBe("0");
  await button("Sign out");
  await expect(page.getByText("Sign in")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Sign in")).toBeEnabled();
});
test("API replay, duplicate conflict, throttling and RLS", async ({
  request,
}) => {
  const data = example();
  const post = (body: unknown) =>
    request
      .post("/api/applications", { data: body as object })
      .then((r) => r.status());
  expect(await post({ ...data, companyFax: "bot" })).toBe(400);
  expect(
    await post({
      ...data,
      answers: { ...data.answers, website: "javascript:foo" },
    }),
  ).toBe(400);
  expect(await Promise.all([post(data), post(data)])).toEqual([200, 200]);
  expect(await post({ ...data, requestId: crypto.randomUUID() })).toBe(409);
  expect(await post({ ...data, marketing: true })).toBe(409);
  expect(fixture("select count(*) from intake.applications")).toBe("1");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    expect(
      await sql`select intake.matches_environment('production') as allowed`.then(
        (rows) => rows[0].allowed,
      ),
    ).toBe(false);
    expect(await sql`select * from intake.applications`).toHaveLength(0);
    expect(
      await sql`delete from intake.applications returning id`,
    ).toHaveLength(0);
    await expect(sql`select * from intake.admins`).rejects.toThrow();
    await expect(
      sql`update intake.applications set status='Approved'`,
    ).rejects.toThrow();
    await expect(
      sql`select intake.receive(${crypto.randomUUID()},repeat('0',64),${sql.json({ ...data.answers, role: "forbidden" })},1,'2026-12-17',false)`,
    ).rejects.toThrow();
  } finally {
    await sql.end();
  }
  await post(data);
  await post(data);
  expect(await post(data)).toBe(429);
  expect(
    (
      await request.post("/api/admin", {
        data: { action: "export", filters: {} },
      })
    ).status(),
  ).toBe(403);
});

test("anonymous access and privacy", async ({ page }) => {
  await page.goto("/privacy");
  await check(page);
  expect(
    await page.evaluate(
      async () =>
        (
          await fetch("/api/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "detail", id: crypto.randomUUID() }),
          })
        ).status,
    ),
  ).toBe(401);
  await page.goto("/admin");
  await expect(page.getByText("Sign in")).toBeEnabled();
  await check(page);
});
