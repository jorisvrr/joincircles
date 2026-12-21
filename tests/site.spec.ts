import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import postgres from "postgres";
import { example } from "./example";
import { execFileSync } from "node:child_process";
import { totp } from "./totp.mjs";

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
const room = "/" + process.env.REVIEW_PATH;
const services = "http://127.0.0.1:3382";
type Sent = { key: string; refused: boolean; to: string[]; from: string; subject: string; html: string; text: string; reply_to?: string };
const emails = async (): Promise<Sent[]> => (await fetch(services + "/emails")).json();
/** The key a phone would scan. */
async function secret(page: Page) {
  await page.getByText("Can’t scan it?").click();
  return (await page.locator(".authenticator code").textContent())!;
}
async function password(page: Page, email = "reviewer@example.invalid", value = process.env.TEST_PASSWORD!) {
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(value);
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function code(page: Page, value: string) {
  await page.getByLabel("One-time code").fill(value);
  await page.getByRole("button", { name: /ontinue/ }).click();
}
test.beforeEach(async () => {
  fixture(
    "truncate intake.buckets, intake.history, intake.emails, intake.audit, intake.applications",
  );
  await fetch(services + "/reset");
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

  /* Both emails go out once, and neither carries answers or the review room's address. */
  await expect.poll(async () => (await emails()).length).toBe(2);
  const [toApplicant, toFounder] = (await emails()).sort((a) =>
    a.to[0] === "river@example.invalid" ? -1 : 1,
  );
  expect(toApplicant.to).toEqual(["river@example.invalid"]);
  expect(toApplicant.text).toContain("Thank you, Rowan.");
  expect(toFounder.to).toEqual(["founder@example.invalid"]);
  expect(toFounder.text).toContain("Rowan Example");
  for (const sent of [toApplicant, toFounder]) {
    expect(sent.html + sent.text).not.toContain(process.env.REVIEW_PATH);
    expect(sent.html + sent.text).not.toContain("=1+1");
  }

  await page.goto(room);
  await password(page, "outsider@example.invalid");
  await expect(alert).toHaveText("Those details don’t give access.");
  await password(page, "reviewer@example.invalid", "wrong password");
  await expect(alert).toHaveText("Those details don’t give access.");
  await password(page);
  await expect(page.getByRole("heading", { name: "Set up a second step" })).toBeVisible();
  const key = await secret(page);
  await check(page);
  await capture(page, info.project.name + "-authenticator");
  await code(page, "000000");
  await expect(alert).toHaveText("That code isn’t right. Use the newest one in your app.");
  await code(page, totp(key));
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
  await expect(page.getByText(/^Sent \d/)).toBeVisible();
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
  await button("Activity");
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
  for (const entry of [
    "Deleted an application",
    "Exported a CSV",
    "Reviewed an application",
    "Opened an application",
    "Signed in",
    "Authenticator added",
    "Wrong one-time code",
    "Sign-in refused",
    "Access denied",
  ])
    await expect(page.locator(".activity li", { hasText: entry }).first()).toBeVisible();
  /* The log keeps no names once an application is erased. */
  await expect(page.locator(".activity")).not.toContainText("Rowan");
  await check(page);
  await capture(page, info.project.name + "-activity");
  await page.locator(".activity").getByRole("button", { name: "Applications" }).click();
  await expect(page.getByText("No applications yet")).toBeVisible();
  await button("Sign out");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.reload();
  /* The next sign-in asks for the code, not for a new authenticator. */
  await password(page);
  await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
  await check(page);
  await capture(page, info.project.name + "-code");
  await code(page, totp(key));
  await expect(page.getByText("No applications yet")).toBeVisible();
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
      sql`select intake.receive(${crypto.randomUUID()},repeat('0',64),${sql.json({ ...data.answers, role: "forbidden" })},1,'2026-12-21',false)`,
    ).rejects.toThrow();
  } finally {
    await sql.end();
  }
  await post(data);
  await post(data);
  expect(await post(data)).toBe(429);
});

test("privacy page", async ({ page }) => {
  await page.goto("/privacy");
  await check(page);
});

test("the review room refuses everyone but a verified reviewer", async ({
  page,
  request,
  baseURL,
}, info) => {
  const data = example();
  expect(
    (await request.post("/api/applications", { data, headers: { Origin: baseURL! } })).status(),
  ).toBe(200);
  const id = fixture("select id from intake.applications");
  const version = "2026-12-21T00:00:00Z";
  const filters = { search: "", location: "", industry: "", role: "", source: "", status: "" };
  const everything = [
    { action: "list", filters, page: 0 },
    { action: "export", filters, batch: 0 },
    { action: "detail", id },
    { action: "activity", page: 0 },
    { action: "resend", id },
    { action: "review", id, version, status: "Approved", note: "" },
    { action: "delete", id, version, confirm: "DELETE" },
  ];
  const headers = { Origin: baseURL!, "Sec-Fetch-Site": "same-origin" };
  const cookie = (value: string) => ({ ...headers, Cookie: "circles-review=" + value });
  const post = async (body: object, h: Record<string, string> = headers, path = room + "/api") => {
    const res = await request.post(path, { data: body, headers: h });
    return { status: res.status(), text: await res.text(), headers: res.headers() };
  };
  const refusesAll = async (h: Record<string, string>, status: number) => {
    for (const command of everything) {
      const res = await post(command, h);
      expect([command.action, res.status]).toEqual([command.action, status]);
      expect(res.text).not.toContain("example.invalid");
    }
  };

  /* The old and any guessed address are ordinary missing pages, for the page and the API. */
  for (const path of ["/admin", "/review", "/dashboard", room + "x", room.toUpperCase()]) {
    expect((await request.get(path)).status(), path).toBe(404);
    expect((await post(everything[0], headers, path + "/api")).status, path).toBe(404);
  }
  expect((await post(everything[0], headers, "/api/admin")).status).toBe(404);

  /* Without a session the page is only a sign-in form: no data and no dashboard. */
  const anonymous = await request.get(room);
  expect(anonymous.status()).toBe(200);
  expect(anonymous.headers()["x-robots-tag"]).toContain("noindex");
  expect(anonymous.headers()["cache-control"]).toContain("no-store");
  expect(await anonymous.text()).toMatch(/<meta name="robots" content="noindex/);
  expect(await anonymous.text()).not.toContain("example.invalid");
  await refusesAll(headers, 401);
  await refusesAll(cookie("forged"), 401);
  const unsigned = [{ alg: "none" }, { sub: "22222222-2222-4222-8222-222222222222", aal: "aal2", exp: 4e9 }]
    .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
    .join(".");
  await refusesAll(cookie(unsigned + "."), 401);

  /* Requests from anywhere but the room's own page. */
  for (const h of [
    {},
    { Origin: "https://elsewhere.example", "Sec-Fetch-Site": "same-origin" },
    { Origin: baseURL!, "Sec-Fetch-Site": "cross-site" },
    { Origin: baseURL!, "Sec-Fetch-Site": "same-site" },
  ] as Record<string, string>[])
    await refusesAll(h, 403);
  expect((await request.get(room + "/api")).status()).toBe(405);

  /* A valid account that isn't a reviewer, and a wrong password, get the same answer. */
  const login = (email: string, value = process.env.TEST_PASSWORD!) =>
    post({ action: "login", email, password: value });
  const outsider = await login("outsider@example.invalid");
  const wrong = await login("reviewer@example.invalid", "wrong");
  expect(outsider.status).toBe(401);
  expect([wrong.status, wrong.text]).toEqual([outsider.status, outsider.text]);
  expect(outsider.headers["set-cookie"]).toBeUndefined();

  /* The password alone opens nothing. */
  await page.goto(room);
  await password(page);
  const key = await secret(page);
  const session = async () =>
    (await page.context().cookies(baseURL + room)).find((c) => c.name === "circles-review")!;
  const half = await session();
  expect([half.httpOnly, half.sameSite, half.path]).toEqual([true, "Strict", room]);
  expect(half.expires - Date.now() / 1000).toBeLessThanOrEqual(1801);
  await refusesAll(cookie(half.value), 401);
  expect(await (await request.get(room, { headers: { Cookie: "circles-review=" + half.value } })).text()).not.toContain("Clear filters");
  expect(await page.context().cookies(baseURL + "/")).toHaveLength(0);

  /* With the code, everything works; the unverified token still doesn't. */
  await code(page, totp(key));
  await expect(page.getByText(data.answers.fullName)).toBeVisible();
  const full = await session();
  expect((await post(everything[2], cookie(full.value))).status).toBe(200);
  await refusesAll(cookie(half.value), 401);
  expect((await post({ action: "enroll" }, cookie(full.value))).status).toBe(403);

  /* Taken off the allowlist: refused at once, although the session is still valid at Supabase. */
  const admin = "'22222222-2222-4222-8222-222222222222'";
  fixture(`delete from intake.admins where user_id=${admin}`);
  try {
    expect((await post(everything[2], cookie(full.value))).status).toBe(401);
  } finally {
    fixture(`insert into intake.admins values (${admin})`);
  }
  /* That refusal also ended the session, so the copied cookie stays useless. */
  await refusesAll(cookie(full.value), 401);
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();

  /* Signing out ends the session on the server too. */
  await password(page);
  await code(page, totp(key));
  await expect(page.getByText(data.answers.fullName)).toBeVisible();
  const copied = await session();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await refusesAll(cookie(copied.value), 401);

  /* Nothing above changed or removed the application. */
  expect(fixture("select status from intake.applications")).toBe("Received");

  /* Limits: one-time codes per person, then sign-ins per source. */
  fixture("truncate intake.buckets");
  await password(page);
  await expect(page.getByLabel("One-time code")).toBeVisible();
  const again = cookie((await session()).value);
  for (let i = 0; i < 8; i++)
    expect((await post({ action: "verify", code: "000000" }, again)).status).toBe(400);
  expect((await post({ action: "verify", code: totp(key) }, again)).status).toBe(429);
  await code(page, totp(key));
  await expect(page.locator("[role=alert].banner")).toHaveText(/Too many attempts/);
  await check(page);
  await capture(page, info.project.name + "-limited");
  for (let i = 0; i < 7; i++) expect((await login("reviewer@example.invalid", "wrong")).status).toBe(401);
  expect((await login("reviewer@example.invalid")).status).toBe(429);
  expect((await login("reviewer@example.invalid")).status).toBe(429);
  /* Blocked attempts are in the log, once per source instead of once per attempt. */
  expect(fixture("select count(*) from intake.audit where action='signin.limited' and actor is null")).toBe("1");
});

test("the database protects itself", async ({ request, baseURL }) => {
  expect(
    (await request.post("/api/applications", { data: example(), headers: { Origin: baseURL! } })).status(),
  ).toBe(200);
  await expect.poll(() => fixture("select count(*) from intake.emails where state='sent'")).toBe("2");
  const id = fixture("select id from intake.applications");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const refused = (query: Promise<unknown>) => expect(query).rejects.toThrow(/permission denied|Forbidden|Unknown refusal/);
  try {
    /* The website's own database account sees nothing until a listed reviewer is bound to the transaction. */
    for (const table of ["applications", "history", "emails", "audit"])
      expect(await sql`select * from intake.${sql.unsafe(table)}`).toHaveLength(0);
    await refused(sql`select intake.record('application.opened',${id},'')`);
    await refused(sql`select intake.record_refusal('application.deleted',null,'')`);
    await sql.begin(async (tx) => {
      await tx`select set_config('circles.reviewer','33333333-3333-4333-8333-333333333333',true)`;
      expect(await tx`select * from intake.applications`).toHaveLength(0);
    });
    /* Even a reviewer can't rewrite the log, add themselves to the allowlist or forge an entry. */
    for (const query of [
      "update intake.audit set action='x.y'",
      "delete from intake.audit",
      "truncate intake.audit",
      "insert into intake.audit(action) values('session.started')",
      "insert into intake.admins values(gen_random_uuid())",
      "update intake.emails set state='failed'",
      "insert into intake.applications default values",
      "create table intake.x()",
    ])
      await refused(
        sql.begin(async (tx) => {
          await tx`select set_config('circles.reviewer','22222222-2222-4222-8222-222222222222',true)`;
          expect(await tx`select 1 from intake.applications`).toHaveLength(1);
          await tx.unsafe(query);
        }),
      );
  } finally {
    await sql.end();
  }
});

test("a confirmation that fails can be sent again, and a repeat never sends twice", async ({
  page,
  request,
  baseURL,
}) => {
  const data = example();
  data.answers.email = "bounce@example.invalid";
  const submit = () => request.post("/api/applications", { data, headers: { Origin: baseURL! } });
  expect((await submit()).status()).toBe(200);
  await expect.poll(() => fixture("select string_agg(kind||' '||state,',' order by kind) from intake.emails")).toBe("confirmation failed,notification sent");
  await page.goto(room);
  await password(page);
  await code(page, totp(await secret(page)));
  await page.getByRole("button", { name: data.answers.fullName }).click();
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(page.getByText("Confirmation sent.")).toBeVisible();
  await expect(page.getByText(/^Sent \d/)).toBeVisible();
  expect((await submit()).status()).toBe(200);
  await page.waitForTimeout(500);
  expect((await emails()).filter((e) => !e.refused)).toHaveLength(2);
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
  /* The review room's address appears nowhere public: files, pages or scripts. */
  const scripts = [
    ...(await (await request.get("/")).text()).matchAll(/(?:src|href)="(\/_next\/[^"]+)"/g),
  ].map((m) => m[1]);
  expect(scripts.length).toBeGreaterThan(3);
  for (const path of ["/", "/apply", "/privacy", "/robots.txt", "/sitemap.xml", ...scripts])
    expect(await (await request.get(path)).text(), path).not.toContain(process.env.REVIEW_PATH);
  expect((await request.get("/email-orbit.png")).headers()["cross-origin-resource-policy"]).toBe("cross-origin");
  const missing = await page.goto("/no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "This page isn’t here." }),
  ).toBeVisible();
  await check(page);
  await page.getByRole("link", { name: "Back to Circles" }).click();
  await expect(page).toHaveURL(/\/$/);
});
