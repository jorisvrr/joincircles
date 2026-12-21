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
test("responsive landing, keyboard access and the handover", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Life, well connected.",
  );
  await check(page);
  await capture(page, info.project.name + "-home");
  expect(
    await page
      .locator(".emblem .ring")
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
  await page.setViewportSize(info.project.use.viewport!);
  const apply = page.getByRole("link", { name: "Apply for membership" });
  if (info.project.name === "chrome") {
    for (
      let i = 0;
      i < 4 && !(await apply.evaluate((a) => a === document.activeElement));
      i++
    )
      await page.keyboard.press("Tab");
    await expect(apply).toBeFocused();
    await page.keyboard.press("Enter");
  } else await apply.click();
  await expect(page.getByText("Begin application")).toBeVisible();
  /* Reached from the landing page, the Orbit carries across instead of redrawing. */
  await expect(page.locator(".story .orbit")).not.toHaveAttribute("data-draw");
});
test("application, validation, recovery and private review", async ({
  page,
}, info) => {
  const chrome = info.project.name === "chrome";
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const next = () => page.locator(".form-actions .button-primary").click();
  const choose = (s: string) => page.getByText(s, { exact: true }).click();
  const alert = page.locator("main [role=alert]");
  const write = async (v: string) => {
    await page.locator("textarea").fill(v);
    await next();
  };
  await page.goto("/apply");
  await check(page);
  await capture(page, info.project.name + "-intro");
  await button("Begin application");
  await next();
  await expect(alert).toBeVisible();
  await page.locator("#fullName").fill("River Example");
  await check(page);
  await capture(page, info.project.name + "-question");
  await next();
  await expect(
    page.getByText("Good to meet you, River.").first(),
  ).toBeAttached();
  await check(page);
  await capture(page, info.project.name + "-greeting");
  await button("Continue");
  await page.locator("#city").fill("Delft");
  await page.locator("#country").fill("Netherlands");
  /* Browser back returns to the previous question with its answer kept. */
  await page.goBack();
  await expect(page.locator("#fullName")).toHaveValue("River Example");
  await page.reload();
  await expect(page.locator("#fullName")).toHaveValue("River Example");
  await next();
  await button("Continue");
  await expect(page.locator("#city")).toHaveValue("Delft");
  await next();
  await choose("Creative or designer");
  await capture(page, info.project.name + "-selection");
  if (chrome) await page.keyboard.press("Enter");
  else await next();
  await choose("Design");
  await choose("Music");
  await next();
  await page
    .locator("textarea")
    .fill("Making a typeface for a museum’s new identity.");
  await capture(page, info.project.name + "-written");
  await next();
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
  await next();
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
  await capture(page, info.project.name + "-referral");
  await next();
  await expect(page.getByText("You’re well connected.").first()).toBeAttached();
  await button("Continue");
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
  await expect(alert).toBeVisible();
  await page.setViewportSize(info.project.use.viewport!);
  await page.locator("#email").fill("river@example.invalid");
  await page.locator("#whatsapp").fill("+31 6 00000000");
  await capture(page, info.project.name + "-contact");
  await next();
  await write("=1+1");
  await page.locator(".row").filter({ hasText: /^Name/ }).click();
  await page.locator("#fullName").fill("Rowan Example");
  await next();
  await expect(page.getByText("Rowan Example")).toBeVisible();
  await next();
  await expect(alert).toBeVisible();
  await expect(page.locator("#acknowledge")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByText("I’ve read", { exact: false }).click();
  await check(page);
  await capture(page, info.project.name + "-review");
  await page.route("**/api/applications", (route) => route.abort(), {
    times: 1,
  });
  await next();
  await expect(alert).toContainText("couldn’t confirm");
  fixture(
    "revoke execute on function intake.receive(uuid,text,jsonb,integer,text,boolean) from circles_web",
  );
  try {
    const response = page.waitForResponse("**/api/applications");
    await next();
    expect((await response).status()).toBe(503);
    await expect(alert).toContainText("couldn’t confirm");
    expect(fixture("select count(*) from intake.applications")).toBe("0");
  } finally {
    fixture(
      "grant execute on function intake.receive(uuid,text,jsonb,integer,text,boolean) to circles_web",
    );
  }
  await next();
  await expect(page.getByText("Application received")).toBeVisible();
  await expect(page.getByText("Thank you, Rowan.").first()).toBeAttached();
  await expect(
    page.getByRole("link", { name: "Follow Circles on Instagram" }),
  ).toHaveAttribute("href", "https://www.instagram.com/circles.private/");
  await check(page);
  await capture(page, info.project.name + "-received");
  expect(fixture("select email from intake.applications")).toBe(
    "river@example.invalid",
  );
  /* After sending, going back leaves the flow instead of reopening answers. */
  await page.goBack().catch(() => {});
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);

  await page.goto("/admin");
  await expect(page.getByText("Sign in")).toBeEnabled();
  async function login(email: string) {
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(process.env.TEST_PASSWORD!);
    await button("Sign in");
  }
  await login("outsider@example.invalid");
  await expect(alert).toHaveText("Access denied.");
  await login("reviewer@example.invalid");
  await expect(page.getByText("Rowan Example")).toBeVisible();
  await check(page);
  await capture(page, info.project.name + "-dashboard");
  const tab = (name: string) =>
    page.getByRole("group", { name: "Status" }).getByRole("button", { name });
  await expect(tab("Received 1")).toBeVisible();
  await expect(page.getByText("The application form is open.")).toBeVisible();
  await page.getByLabel("Industry", { exact: true }).selectOption("Design");
  await page
    .getByLabel("Role", { exact: true })
    .selectOption("Creative or designer");
  await page.getByLabel("City or country").fill("Delft");
  await page
    .getByLabel("Source", { exact: true })
    .selectOption("Referred by someone");
  await button("Filter");
  await tab("Received 1").click();
  await expect(tab("Received 1")).toHaveAttribute("aria-pressed", "true");
  await choose("Interests");
  await expect(
    page.locator(".interests li").filter({ hasText: "Private gatherings" }),
  ).toContainText("1");
  await page.getByLabel("Name or email").fill("No match");
  await button("Filter");
  await expect(page.getByText("0 applications")).toBeVisible();
  await expect(page.getByText("No matches")).toBeVisible();
  await button("Clear filters");
  await choose("Rowan Example");
  await check(page);
  await capture(page, info.project.name + "-detail");
  await page.getByLabel("Review status").selectOption("Waitlisted");
  await page.getByLabel("Private note").fill("Follow up in spring");
  await button("Save review");
  await expect(page.getByText("Review saved.")).toBeVisible();
  await expect(
    page.getByText("Follow up in spring", { exact: true }),
  ).toBeVisible();
  await button("Applications");
  await expect(tab("Waitlisted 1")).toBeVisible();
  /* The Received tab is still selected, so the waitlisted application has left it. */
  await expect(page.getByText("No matches")).toBeVisible();
  await tab("All 1").click();
  await expect(page.locator(".list .pill")).toHaveText(/Waitlisted/);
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
  expect(fixture("select count(*) from intake.applications")).toBe("1");
  await button("Confirm permanent deletion");
  await expect(page.getByText("Application deleted.")).toBeVisible();
  await expect(page.getByText("No applications yet")).toBeVisible();
  expect(fixture("select count(*) from intake.history")).toBe("0");
  await button("Sign out");
  await expect(page.getByText("Sign in")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Sign in")).toBeEnabled();
});
test("API replay, duplicate conflict, throttling and RLS", async ({
  request,
  baseURL,
}) => {
  const data = example();
  const post = (body: unknown, origin: string | undefined = baseURL) =>
    request
      .post("/api/applications", {
        data: body as object,
        headers: origin ? { Origin: origin } : {},
      })
      .then((r) => r.status());
  /* Only this site's own form may submit; refusals don't use up the visitor's attempts. */
  expect(await post(data, "https://elsewhere.example")).toBe(403);
  expect(await post(data, "")).toBe(403);
  expect(fixture("select count(*) from intake.buckets")).toBe("0");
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

test("brand links, metadata, robots, sitemap and not found", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Circles — Life, well connected.");
  const instagram = page.getByRole("link", { name: "Instagram" });
  await expect(instagram).toHaveAttribute(
    "href",
    "https://www.instagram.com/circles.private/",
  );
  await expect(instagram).toHaveAttribute("target", "_blank");
  await expect(instagram).toHaveAttribute("rel", /noreferrer/);
  const meta = (selector: string, attribute = "content") =>
    page.locator(selector).first().getAttribute(attribute);
  expect(await meta('link[rel="canonical"]', "href")).toBe(
    "https://joincircles.vip",
  );
  expect(await meta('meta[name="description"]')).toBe(
    "A private network for founders, creatives, investors and the curious. Membership by application.",
  );
  expect(await meta('meta[property="og:title"]')).toBe(
    "Circles — Life, well connected.",
  );
  expect(await meta('meta[property="og:image"]')).toContain(
    "https://joincircles.vip/opengraph-image",
  );
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
  expect(await meta('link[rel="apple-touch-icon"]', "href")).toContain(
    "/apple-icon",
  );
  /* Local and preview builds are never indexable. */
  expect(await meta('meta[name="robots"]')).toBe("noindex, nofollow");
  for (const path of [
    "/opengraph-image.png",
    "/apple-icon.png",
    "/favicon.ico",
    "/icon.svg",
  ]) {
    const asset = await request.get(path);
    expect(asset.status(), path).toBe(200);
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://joincircles.vip</loc>");
  expect(sitemap).toContain("<loc>https://joincircles.vip/privacy</loc>");
  expect(sitemap).not.toContain("admin");
  const admin = await request.get("/admin");
  expect(admin.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  const missing = await page.goto("/no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "This page isn’t here." }),
  ).toBeVisible();
  await check(page);
  await page.getByRole("link", { name: "Back to Circles" }).click();
  await expect(page).toHaveURL(/\/$/);
});
