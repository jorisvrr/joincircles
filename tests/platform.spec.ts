/**
 * The member platform, end to end, against the local Supabase stack (Auth, Realtime, Storage and
 * Postgres with row-level security). Everyone here is fabricated: a founder, two applicants, someone
 * invited directly, and an anonymous visitor. Each step starts from what the earlier ones left.
 */
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { application, email, fixture, lit, mailTo } from "./fixture";
import { accounts, disaster, everything, losePhotos, rescue, storedPhotos } from "./shared";
import { totp } from "./totp.mjs";

const password = "Fabricated-" + Math.random().toString(36).slice(2, 10) + "1";
const room = "/" + process.env.REVIEW_PATH;
const founder = "reviewer@example.invalid";

async function settled(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity),
    undefined,
    { timeout: 10_000 },
  );
}
/** Accessibility, sideways scrolling, and a picture when asked for. */
async function check(page: Page, name: string) {
  await settled(page);
  if (process.env.CAPTURE)
    await page.screenshot({ path: `${process.env.CAPTURE}/${test.info().project.name}-${name}.png`, fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect.soft(wide, name + " scrolls sideways").toBeLessThanOrEqual(0);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect.soft(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]), name).toEqual([]);
}

/** A colourful picture, so a photo that doesn't load can be told from one that does. */
async function photo(page: Page, name: string, hue: number, width = 480, height = 360) {
  const url = await page.evaluate(([h, w, t]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: t });
    const c = canvas.getContext("2d")!;
    const fill = c.createLinearGradient(0, 0, w, t);
    fill.addColorStop(0, `hsl(${h} 45% 62%)`);
    fill.addColorStop(1, `hsl(${h + 50} 40% 28%)`);
    c.fillStyle = fill;
    c.fillRect(0, 0, w, t);
    return canvas.toDataURL("image/png");
  }, [hue, width, height] as const);
  return { name, mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") };
}
/**
 * Runs a step and, if it fails, attaches what each page showed and the relevant rows, so an
 * intermittent failure leaves evidence behind. Only fabricated test data is involved.
 */
async function diagnose(name: string, pages: Record<string, Page>, queries: () => string[], run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    const notes: string[] = [];
    for (const [who, page] of Object.entries(pages)) {
      const shown = await page.locator("main").innerText({ timeout: 2_000 }).catch(() => "(nothing readable)");
      notes.push(`${who} at ${page.url()}\n${shown.slice(0, 2_000)}`);
    }
    for (const query of queries()) {
      let rows: string;
      try { rows = fixture(query); } catch (e) { rows = String(e); }
      notes.push(query + "\n" + rows);
    }
    await test.info().attach(name + " diagnostics", { body: notes.join("\n\n"), contentType: "text/plain" });
    console.error(`[${name}] diagnostics\n` + notes.join("\n\n"));
    throw error;
  }
}
const loaded = (image: Locator) => expect.poll(() => image.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), { timeout: 15_000 }).toBe(true);
/**
 * An address that isn't this member's to open. The loading screen is streamed first, so the status is
 * already 200 when the page finds nothing: what counts is that the whole reply holds nothing of it.
 */
async function closed(page: Page, path: string, ...secrets: string[]) {
  const text = await (await page.goto(path))!.text();
  await expect(page.getByRole("heading", { name: "Not available" })).toBeVisible();
  for (const secret of secrets) expect(text, path + " gives something away").not.toContain(secret);
}

type Person = { name: string; email: string; handle: string };
const person = (first: string, run: string): Person => ({
  name: `${first} Example`,
  email: `${first.toLowerCase()}-${run}@example.test`,
  handle: `${first.toLowerCase()}_${run}`,
});
const section = (admin: Page, name: string) =>
  admin.getByRole("navigation", { name: "Sections" }).getByRole("button", { name, exact: true }).click();
/** A command sent straight to the review room's address, past its buttons. */
const command = (page: Page, body: object) =>
  page.evaluate(async (data) => {
    const r = await fetch(location.pathname + "/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, body);
/** The personal link in an invitation email, on this server. */
const invitation = (html: string) => {
  const link = html.match(/href="([^"]*\/invite\/[A-Za-z0-9_-]{43})"/)![1];
  return link.slice(link.indexOf("/invite/"));
};
const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();
const step = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
/** The newest six-digit code sent to an address. */
const sentCode = async (to: string, after = "") => {
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = (await email(to, /is your Circles code$/)).subject.slice(0, 6);
    if (found !== after) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw Error("No new code for " + to);
};

/** From the invitation's first screen to the address. A tap before the page has come to life is tried again. */
async function begin(page: Page) {
  await step(page, "You’re invited.");
  await expect(async () => {
    await page.getByRole("button", { name: "Accept invitation" }).click({ timeout: 2000 });
    await expect(page.getByRole("heading", { level: 1, name: "Your email" })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}
/** Accepts an invitation link: the address (typed when the link has none), its code, a password. */
async function accept(page: Page, link: string, address: string, typed = false) {
  await page.goto(link);
  await begin(page);
  const before = (await mailTo(address)).find((e) => /is your Circles code$/.test(e.subject))?.subject.slice(0, 6) ?? "";
  if (typed) {
    await page.locator("[name=email]").fill(address);
    await page.getByRole("button", { name: "Send code" }).click();
  } else await page.getByRole("button", { name: "Send my code" }).click();
  await step(page, "Check your email");
  await page.locator("[name=code]").fill(await sentCode(address, before));
  await step(page, "Choose a password");
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=terms]").check();
  await page.getByRole("button", { name: "Create my membership" }).click();
}
async function signIn(page: Page, address: string, secret = password) {
  await page.goto("/app");
  await page.locator("[name=email]").fill(address);
  await page.locator("[name=password]").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}
/** Fills only what has to be filled. */
async function hurry(page: Page, who: Person, city = "Amsterdam") {
  await step(page, "Good to meet you.");
  // Someone invited by a link without a name gives it here.
  if (!(await page.locator("[name=first_name]").inputValue())) {
    await page.locator("[name=first_name]").fill(who.name.split(" ")[0]);
    await page.locator("[name=last_name]").fill(who.name.split(" ")[1]);
  }
  await page.locator("[name=handle]").fill(who.handle);
  await expect(page.locator("#handle-hint")).toHaveText("Available");
  await next(page);
  await step(page, "A photo of you");
  await next(page);
  await step(page, "Where do you live?");
  if (!(await page.locator("[name=country_code]").inputValue())) {
    await page.getByRole("combobox", { name: "Country" }).fill("Netherlands");
    await page.getByRole("option", { name: "Netherlands", exact: true }).click();
  }
  if ((await page.getByRole("combobox", { name: "City" }).inputValue()) !== city) {
    await page.getByRole("combobox", { name: "City" }).fill(city);
    await page.getByRole("option", { name: new RegExp("^" + city) }).first().click();
  }
  await next(page);
  await step(page, "What do you do?");
  if (!(await page.locator("[name=headline]").inputValue())) await page.locator("[name=headline]").fill("Photographer");
  for (const title of ["In your own words", "What draws you in?", "Find you elsewhere", "On your terms", "You're in."]) {
    await next(page);
    await step(page, title);
  }
  await page.getByRole("button", { name: "Enter Circles" }).click();
  await expect(page).toHaveURL(/\/app\/today$/);
}

test("the private beta, across accounts", async ({ browser, baseURL, viewport, isMobile, hasTouch }, info) => {
  test.setTimeout(600_000);
  await accounts();
  fixture("truncate intake.buckets; delete from auth.mfa_factors; update private.settings set value = 'true' where key = 'beta'");
  const run = (info.project.name === "chrome" ? "c" : "w") + Math.random().toString(36).slice(2, 7);
  const contexts: BrowserContext[] = [];
  const problems: string[] = [];
  const open = async (b: Browser) => {
    const context = await b.newContext({ baseURL, viewport, isMobile, hasTouch, reducedMotion: "reduce", timezoneId: "America/New_York" });
    contexts.push(context);
    const page = await context.newPage();
    page.on("dialog", (d) => void d.accept(d.type() === "prompt" ? "Fabricated reason" : undefined));
    page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
    return page;
  };
  const ada = person("Ada", run);
  const ben = person("Ben", run);
  const cy = person("Cy", run);
  const apps = { ada: application(ada.name, ada.email), ben: application(ben.name, ben.email) };
  const idOf = (who: Person) => fixture(`select id from auth.users where email = ${lit(who.email)}`).split("\n").pop()!;
  const cohort = "Testers " + run;
  try {
    await test.step("1. A visitor sees nothing of the network", async () => {
      const visitor = await open(browser);
      for (const path of ["/app/today", "/app/people/joris", "/app/messages", "/app/account/export"]) {
        await visitor.goto(path);
        await expect(visitor).toHaveURL(/\/app\?next=/);
      }
      expect((await visitor.request.get("/app/session")).status()).toBe(403);
      // Another site can't sign anyone out.
      expect((await visitor.request.post("/app/session", { headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" }, maxRedirects: 0 })).status()).toBe(403);
      expect(await visitor.evaluate(() => fetch("/app/session").then((r) => r.status))).toBe(401);
      expect(await (await visitor.request.get("/manifest.webmanifest")).json()).toMatchObject({ start_url: "/app/today", scope: "/app", display: "standalone" });
      await visitor.goto("/");
      await visitor.getByRole("link", { name: "Member login" }).click();
      await expect(visitor.getByRole("heading", { name: "Member login" })).toBeVisible();
      await check(visitor, "login");
      await visitor.goto("/app/join");
      await check(visitor, "join");
      await visitor.goto("/app/rules");
      await expect(visitor.getByRole("heading", { level: 1, name: "House rules" })).toBeVisible();
      await check(visitor, "rules");
      await visitor.goto("/app/privacy");
      await expect(visitor.getByRole("heading", { level: 1, name: "Members’ privacy" })).toBeVisible();
      await check(visitor, "privacy");
      await signIn(visitor, "nobody@example.test", "not-a-password-1");
      await expect(visitor.getByText("That email and password don't match a membership.")).toBeVisible();
    });

    const admin = await open(browser);
    await test.step("2. The founder signs in to the review room with a second step", async () => {
      await admin.goto(room);
      await admin.locator("[name=email]").fill(founder);
      await admin.locator("[name=password]").fill(process.env.TEST_PASSWORD!);
      await admin.getByRole("button", { name: "Sign in" }).click();
      await admin.getByText("Can’t scan it?").click();
      const secret = (await admin.locator(".authenticator code").textContent())!.replace(/\s/g, "");
      await admin.getByLabel("One-time code").fill(totp(secret));
      await admin.getByRole("button", { name: /ontinue/ }).click();
      await expect(admin.getByRole("navigation", { name: "Sections" })).toBeVisible();
      await check(admin, "room-applications");
    });

    await test.step("3. Approve and invite at once; a pending applicant can't be invited", async () => {
      expect(await command(admin, { action: "invite", id: apps.ben, cohort: "", send: true })).toEqual({
        status: 403,
        body: { error: "Approve the application first" },
      });
      await admin.getByRole("button", { name: new RegExp(ada.email) }).click();
      await admin.getByLabel("Review status").selectOption("Approved");
      await admin.getByLabel("Approve and invite now").check();
      await admin.getByLabel("Group (optional)").fill(cohort);
      await check(admin, "room-approve");
      await admin.getByRole("button", { name: "Approve and invite" }).click();
      await expect(admin.getByText("Approved and invited.")).toBeVisible();
      await expect(admin.getByText("The invitation was emailed to " + ada.email, { exact: false })).toBeVisible();
      await expect(admin.locator(".link-box code").first()).toHaveText(/\/invite\/[A-Za-z0-9_-]{43}$/);
      await check(admin, "room-invited");
    });

    let benLink = "";
    let cyLink = "";
    await test.step("4. Approve another for later, then make links: for an applicant, and for anyone", async () => {
      await section(admin, "Applications");
      await admin.getByRole("button", { name: new RegExp(ben.email) }).click();
      await admin.getByLabel("Review status").selectOption("Approved");
      await admin.getByRole("button", { name: "Approve and send email" }).click();
      await expect(admin.getByText("The acceptance email has been sent.", { exact: false })).toBeVisible();
      await email(ben.email, /./);
      expect((await mailTo(ben.email)).some((e) => e.html.includes("/invite/"))).toBe(false);
      await section(admin, "Invitations");
      const group = admin.locator("form", { hasText: "Approved applicants" });
      await group.getByRole("checkbox", { name: new RegExp(ben.email) }).check();
      await group.getByLabel("Group (optional)").fill(cohort);
      await group.getByLabel("Email the invitation").uncheck();
      await group.getByRole("button", { name: "Create & copy link" }).click();
      await expect(admin.locator(".link-box").getByText("The link is ready.")).toBeVisible();
      benLink = new URL((await admin.locator(".link-box code").first().textContent())!.trim()).pathname;
      expect((await mailTo(ben.email)).some((e) => e.html.includes("/invite/"))).toBe(false);
      // Nobody named, no address: the quickest way, for a message on Instagram.
      const direct = admin.locator("form", { hasText: "Invite someone directly" });
      await expect(direct.getByLabel("Email the invitation")).not.toBeChecked();
      await direct.getByRole("button", { name: "Create & copy link" }).click();
      await expect(admin.getByText("Whoever confirms an email address with it first becomes the member.", { exact: false })).toBeVisible();
      cyLink = new URL((await admin.locator(".link-box code").first().textContent())!.trim()).pathname;
      await check(admin, "room-invitations");
      // One open invitation per person.
      expect((await command(admin, { action: "invite-person", email: ben.email, name: "", cohort: "", send: false })).status).toBe(409);
      expect((await command(admin, { action: "invite-person", email: "", name: "", cohort: "", send: true })).status).toBe(400);
      // A link that is withdrawn stops working at once, and says so.
      const spare = (await command(admin, { action: "invite-person", email: "", name: "Spare " + run, cohort: "", send: false })).body;
      await section(admin, "Applications");
      await section(admin, "Invitations");
      const card = admin.locator(".invitation-card", { hasText: "Spare " + run });
      await expect(card.getByText("Pending")).toBeVisible();
      await card.getByRole("button", { name: "Withdraw" }).click();
      await expect(admin.getByText("The invitation was withdrawn.")).toBeVisible();
      await expect(card.getByText("Revoked")).toBeVisible();
      const visitor = await open(browser);
      await visitor.goto(new URL(spare.link).pathname);
      await step(visitor, "This invitation was withdrawn.");
      await check(visitor, "invite-withdrawn");
      await visitor.goto("/invite/" + "A".repeat(43));
      await step(visitor, "This link doesn’t work.");
    });

    const a = await open(browser);
    await test.step("5. Ada accepts, stops halfway, and carries on later", async () => {
      const link = invitation((await email(ada.email, /invited to Circles/)).html);
      // Opening the link, as a preview or a scanner would, changes nothing.
      expect((await a.request.get(link)).status()).toBe(200);
      expect((await a.request.get(link)).status()).toBe(200);
      await a.goto(link);
      await expect(a.getByText("Ada, you’ve been personally invited to join Circles.", { exact: false })).toBeVisible();
      await check(a, "invite");
      await begin(a);
      await expect(a.getByText("This invitation is for a•••" + ada.email.split("@")[0].slice(-1) + "@example.test")).toBeVisible();
      await check(a, "invite-email");
      await a.getByRole("button", { name: "Send my code" }).click();
      await step(a, "Check your email");
      const right = await sentCode(ada.email);
      // A wrong code is refused and counted; the right one still works.
      await a.locator("[name=code]").fill(right === "000000" ? "111111" : "000000");
      await expect(a.getByText("That code isn't right.")).toBeVisible();
      await check(a, "invite-code");
      await a.locator("[name=code]").fill(right);
      await step(a, "Choose a password");
      await expect(a.getByText("You’ll sign in with " + ada.email)).toBeVisible();
      await a.locator("[name=password]").fill("short");
      await a.locator("[name=terms]").check();
      await a.getByRole("button", { name: "Create my membership" }).click();
      await expect(a.getByText("Use at least 10 characters.")).toBeVisible();
      await check(a, "invite-password");
      await a.locator("[name=password]").fill(password);
      await a.getByRole("button", { name: "Create my membership" }).click();
      await expect(a).toHaveURL(/\/app\/welcome/);
      // What the application said is filled in; what was private in it is nowhere.
      await expect(a.locator("[name=first_name]")).toHaveValue("Ada");
      await check(a, "welcome-name");
      await a.locator("[name=handle]").fill("joris");
      await expect(a.locator("#handle-hint")).toHaveText(/reserved|taken/i);
      await a.locator("[name=handle]").fill(ada.handle);
      await expect(a.locator("#handle-hint")).toHaveText("Available");
      await next(a);
      await step(a, "A photo of you");
      await a.locator("input[type=file]").setInputFiles(await photo(a, "photo.png", 20));
      await expect(a.getByRole("button", { name: "Change photo" })).toBeVisible();
      await loaded(a.locator(".onboarding .avatar img"));
      await check(a, "welcome-photo");
      await a.getByRole("button", { name: "Later" }).click();
      await expect(a.getByText("You're signed out.")).toBeVisible();
      expect((await a.context().cookies()).filter((c) => c.name.includes("auth-token"))).toEqual([]);
      // Not finished, so there is no way in yet, only back to where Ada was.
      await signIn(a, ada.email);
      await expect(a).toHaveURL(/\/app\/welcome/);
      await a.goto("/app/network");
      await expect(a).toHaveURL(/\/app\/welcome/);
      await step(a, "A photo of you");
      await next(a);
      await step(a, "Where do you live?");
      await expect(a.getByRole("combobox", { name: "City" })).toHaveValue("Amsterdam");
      await check(a, "welcome-place");
      if (!(await a.locator("[name=country_code]").inputValue())) {
        await a.getByRole("combobox", { name: "Country" }).fill("Netherlands");
        await a.getByRole("option", { name: "Netherlands", exact: true }).click();
      }
      await next(a);
      await step(a, "What do you do?");
      await a.locator("[name=headline]").fill("Architect");
      await a.locator("[name=currently]").fill("A fabricated pavilion");
      await check(a, "welcome-work");
      await next(a);
      await step(a, "In your own words");
      await a.locator("[name=bio]").fill("Fabricated for a local test.");
      await next(a);
      await step(a, "What draws you in?");
      await a.locator("[name=specialties]").fill("Timber construction, Light");
      await a.locator("label.chip", { hasText: "Architects" }).click();
      await a.locator("label.chip", { hasText: "Books" }).click();
      await check(a, "welcome-interests");
      await next(a);
      await step(a, "Find you elsewhere");
      await a.locator("[name=link_instagram]").fill("@fabricated.ada");
      await next(a);
      await step(a, "On your terms");
      await check(a, "welcome-preferences");
      await next(a);
      await step(a, "You're in.");
      await check(a, "welcome-card");
      await a.getByRole("button", { name: "Enter Circles" }).click();
      await expect(a).toHaveURL(/\/app\/today$/);
      await expect(a.getByRole("heading", { name: "Welcome to Circles." })).toBeVisible();
      await expect(a.getByText("You're among the first members to experience Circles.")).toBeVisible();
      await check(a, "today-first");
      await a.getByRole("button", { name: "Begin" }).click();
      await expect(a.getByRole("heading", { name: "Welcome to Circles." })).toHaveCount(0);
      // The same link again, from another device: used.
      const second = await open(browser);
      await second.goto(link);
      await step(second, "This invitation has been used.");
      await check(second, "invite-used");
      // An approved applicant's account never gets a role or a seal by itself.
      expect(fixture(`select m.designation || ' ' || m.status || ' ' || (select count(*) from admin.verifications v where v.member_id = m.id) || ' ' || (select count(*) from admin.staff s where s.user_id = m.id) from public.members m where m.id = ${lit(idOf(ada))}`)).toBe("member active 0 0");
    });

    const b = await open(browser);
    const c = await open(browser);
    await test.step("6. Ben accepts his link, and Cy an open one with an address of his own", async () => {
      await accept(b, benLink, ben.email);
      await hurry(b, ben);
      await accept(c, cyLink, cy.email, true);
      await hurry(c, cy, "Rotterdam");
      await email(ada.email, /membership is active/);
      // The open link is now Cy's; nobody else can use it.
      const late = await open(browser);
      await late.goto(cyLink);
      await step(late, "This invitation has been used.");
    });

    await test.step("7. Finding each other, a connection, a decline and a withdrawal", async () => {
      await a.goto("/app/network/members?q=" + encodeURIComponent("@" + ben.handle));
      await check(a, "members");
      await a.getByRole("link", { name: new RegExp(ben.name) }).first().click();
      await expect(a).toHaveURL(new RegExp("/app/people/" + ben.handle));
      await a.getByRole("button", { name: "Connect" }).click();
      await expect(a.getByText("Requested")).toBeVisible();
      await b.goto("/app/today");
      await expect(b.getByText("wants to connect")).toBeVisible();
      await b.goto("/app/network/requests");
      await check(b, "requests");
      await b.getByRole("button", { name: "Accept" }).first().click();
      await expect(b.getByRole("button", { name: "Accept" })).toHaveCount(0);
      await b.goto("/app/people/" + ada.handle);
      await expect(b.getByRole("link", { name: "Message", exact: true })).toBeVisible();
      await expect(b.getByText("A fabricated pavilion")).toBeVisible();
      await check(b, "profile");
      // Nothing from the application or the review shows anywhere on a profile.
      const html = await b.content();
      for (const secret of [ada.email, "Fabricated for a local test\"", "motivation"]) expect(html).not.toContain(secret);
      await c.goto("/app/people/" + ada.handle);
      await c.getByRole("button", { name: "Connect" }).click();
      await expect(c.getByText("Requested")).toBeVisible();
      await a.goto("/app/network/requests");
      await a.getByRole("button", { name: "Decline" }).first().click();
      await expect(a.getByRole("button", { name: "Decline" })).toHaveCount(0);
      await a.goto("/app/network/members?city=Rotterdam");
      await expect(a.getByRole("link", { name: new RegExp(cy.name) }).first()).toBeVisible();
      await expect(a.getByRole("link", { name: new RegExp(ben.name) })).toHaveCount(0);
    });

    let conversation = "";
    await test.step("8. Messages arrive live, with read state, a photo, and after a lost connection", async () => {
      await b.goto("/app/network");
      await b.waitForTimeout(1500); // let the Realtime subscription settle
      await a.goto("/app/messages/new?to=" + ben.handle);
      await a.locator("textarea[name=body]").fill("Hello Ben, fabricated hello from Ada.");
      await a.getByRole("button", { name: "Send" }).click();
      await expect(a).toHaveURL(/\/app\/messages\/[0-9a-f-]{36}$/);
      conversation = a.url().split("/").pop()!;
      await expect(b.locator('[aria-label="new"]:visible, [aria-label*="unread"]:visible').first()).toBeVisible({ timeout: 15_000 });
      await b.goto("/app/messages");
      await check(b, "inbox");
      await b.goto("/app/messages/" + conversation);
      await expect(b.locator(".thread-pane").getByText("Hello Ben, fabricated hello from Ada.")).toBeVisible();
      await expect(a.getByText("Read", { exact: false }).first()).toBeVisible({ timeout: 15_000 });
      await b.getByPlaceholder("Message").fill("Hi Ada, fabricated reply.");
      await b.getByRole("button", { name: "Send", exact: true }).click();
      await expect(a.locator(".thread-pane").getByText("Hi Ada, fabricated reply.")).toBeVisible({ timeout: 15_000 });
      await a.locator(".compose input[type=file]").setInputFiles(await photo(a, "p.png", 200));
      await expect(a.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
      await a.getByRole("button", { name: "Send", exact: true }).click();
      await expect(b.locator(".msg.with-photo img").first()).toBeVisible({ timeout: 15_000 });
      await loaded(b.locator(".msg.with-photo img").first());
      await check(a, "thread");
      // Offline: Ada misses a message and catches up; a message Ada writes meanwhile can be retried.
      await a.context().setOffline(true);
      await a.getByPlaceholder("Message").fill("Written without a connection.");
      await a.getByRole("button", { name: "Send", exact: true }).click();
      await expect(a.getByText("Not sent.", { exact: false }).first()).toBeVisible({ timeout: 20_000 });
      await b.getByPlaceholder("Message").fill("Sent while Ada was away.");
      await b.getByRole("button", { name: "Send", exact: true }).click();
      await expect(b.getByText("Sending…")).toHaveCount(0);
      await a.context().setOffline(false);
      await a.getByRole("button", { name: "Retry" }).click();
      await expect(b.locator(".thread-pane").getByText("Written without a connection.")).toHaveCount(1, { timeout: 15_000 });
      await expect(a.locator(".thread-pane").getByText("Sent while Ada was away.")).toBeVisible({ timeout: 45_000 });
      // Someone else can't open it, not even with the address.
      await closed(c, "/app/messages/" + conversation, "fabricated hello", "fabricated reply", "Sent while Ada", ada.name, ben.name);
    });

    await test.step("9. A message request stays closed until it's accepted", () => diagnose("step 9", { ada: a, cy: c }, () => [
      `select left(bucket, 8) as bucket, attempts, expires from intake.buckets order by expires desc limit 10`,
      `select s.member_id = ${lit(idOf(ada))} as is_ada, s.message_audience from public.member_settings s where s.member_id in (${lit(idOf(ada))}, ${lit(idOf(cy))})`,
      `select m.member_id = ${lit(idOf(cy))} as is_cy, m.state, m.archived, c.created_at from public.conversation_members m join public.conversations c on c.id = m.conversation_id where m.conversation_id in (select conversation_id from public.conversation_members where member_id = ${lit(idOf(cy))})`,
    ], async () => {
      const write = async (text: string) => {
        await c.goto("/app/messages/new?to=" + ada.handle);
        await c.locator("textarea[name=body]").fill(text);
        await c.getByRole("button", { name: "Send" }).click();
      };
      await c.goto("/app/messages/new?to=" + ada.handle);
      await check(c, "message-new");
      // Nothing in common yet, so there is no way to write.
      await write("Fabricated question, too early.");
      await expect(c.getByText("Connect first", { exact: false })).toBeVisible();
      await c.goto("/app/account/profile");
      await c.locator("label.chip", { hasText: "Architects" }).click();
      await c.getByRole("button", { name: /^Save/ }).first().click();
      await expect(c.getByText("Saved", { exact: false }).first()).toBeVisible();
      // Ada only hears from connections until Ada says otherwise.
      await write("Fabricated question, still too early.");
      await expect(c.getByText("Connect first", { exact: false })).toBeVisible();
      await a.goto("/app/account/settings");
      await a.locator("[name=message_audience]").selectOption("requests");
      await a.getByRole("button", { name: /^Save/ }).first().click();
      await expect(a.getByText("Saved", { exact: false }).first()).toBeVisible();
      await write("Fabricated question from Cy.");
      await expect(c).toHaveURL(/\/app\/messages\/[0-9a-f-]{36}$/);
      await expect(c.getByText("Your request is with Ada", { exact: false })).toBeVisible();
      await a.goto("/app/messages");
      expect(await a.content()).not.toContain("Fabricated question from Cy.");
      const answer = await (await a.goto("/app/messages/" + c.url().split("/").pop()))!.text();
      expect(answer).not.toContain("Fabricated question from Cy.");
      await expect(a.getByRole("heading", { name: cy.name + " would like to message you" })).toBeVisible();
      await check(a, "message-request");
      await a.getByRole("button", { name: "Accept" }).click();
      await expect(a.locator(".thread-pane").getByText("Fabricated question from Cy.")).toBeVisible();
      await a.getByPlaceholder("Message").fill("Fabricated welcome.");
      await a.getByRole("button", { name: "Send", exact: true }).click();
      await expect(c.locator(".thread-pane").getByText("Fabricated welcome.")).toBeVisible({ timeout: 15_000 });
    }));

    let post = "";
    await test.step("10. Posts with photos, a mention, replies, reactions and saving", async () => {
      await a.goto("/app/network");
      await a.getByPlaceholder("Share something with members…").fill("Fabricated note for @" + ben.handle + " " + run);
      await a.locator(".composer input[type=file]").setInputFiles([await photo(a, "a.png", 30), await photo(a, "b.png", 130, 360, 480), await photo(a, "c.png", 260)]);
      await expect(a.locator(".composer .added img, .composer .added li")).not.toHaveCount(0);
      await expect(a.getByRole("button", { name: "Share", exact: true })).toBeEnabled({ timeout: 20_000 });
      await a.getByRole("button", { name: "Share", exact: true }).click();
      const mine = a.locator(".post:not(.composer)", { hasText: run }).first();
      await expect(mine).toBeVisible();
      await check(a, "network");
      await b.goto("/app/notifications");
      await expect(b.getByText(/mentioned you/)).toBeVisible();
      // Answered already, so it no longer counts as new.
      expect(fixture(`select count(*) from public.notifications where recipient = ${lit(idOf(ben))} and kind = 'connection.request' and read_at is null`).split("\n").pop()).toBe("0");
      await check(b, "notifications");
      await b.getByRole("button", { name: /mentioned you/ }).click();
      await expect(b).toHaveURL(/\/app\/posts\/[0-9a-f-]{36}/);
      post = b.url().split("/").pop()!.split(/[?#]/)[0];
      await b.getByRole("button", { name: "React", exact: true }).click();
      await expect(b.getByRole("group", { name: /Only the author sees it/ })).toBeVisible();
      await b.getByRole("button", { name: "👏" }).click();
      await expect(b.getByRole("button", { name: "Your reaction: 👏. Change" })).toBeVisible();
      await b.getByRole("button", { name: "Save", exact: true }).click();
      await b.getByPlaceholder("Reply…").fill("A fabricated reply.");
      await b.getByRole("button", { name: "Send reply" }).click();
      await expect(b.getByText("A fabricated reply.")).toBeVisible();
      await a.goto("/app/posts/" + post);
      await a.locator(".tools").getByRole("button", { name: "Reply" }).first().click();
      await a.getByPlaceholder(/Reply to/).fill("And an answer to it.");
      await a.getByRole("button", { name: "Send reply" }).first().click();
      await expect(a.getByText("And an answer to it.")).toBeVisible();
      await expect(a.getByText("Appreciated by " + ben.name)).toBeVisible();
      await check(a, "post");
      await b.goto("/app/network?show=saved");
      await expect(b.locator(".feed .post", { hasText: "Fabricated note for @" + ben.handle + " " + run })).toBeVisible();
    });

    await test.step("11. A gathering: the place stays private until a guest is confirmed", async () => {
      await a.goto("/app/gatherings/new");
      await a.locator("[name=title]").fill("Fabricated supper " + run);
      await a.locator("[name=summary]").fill("A fabricated supper for a local test.");
      await a.locator("[name=capacity]").fill("4");
      await a.locator("[name=starts_at]").fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) + "T19:00");
      await a.locator("[name=area]").fill("Oud-Zuid");
      await a.locator("[name=place]").fill("Fabricated Street 1, ring twice");
      await a.locator("label.chip", { hasText: "Invite only" }).click();
      await check(a, "gathering-new");
      await a.getByRole("button", { name: "Publish" }).click();
      await expect(a.getByText("Published.")).toBeVisible();
      const gathering = a.url().split("/").pop()!.split("?")[0];
      await a.locator("label.row", { hasText: ben.name }).click();
      await a.getByRole("button", { name: "Invite 1" }).click();
      await expect(a.getByText("Invited 1.", { exact: false })).toBeVisible();
      await closed(c, "/app/gatherings/" + gathering, "Fabricated supper", "Oud-Zuid", "Fabricated Street");
      expect((await c.request.get("/app/gatherings/" + gathering + "/calendar")).status()).toBe(404);
      await b.goto("/app/gatherings/" + gathering);
      await expect(b.getByText("Fabricated Street 1")).toHaveCount(0);
      expect(await (await b.request.get("/app/gatherings/" + gathering + "/calendar")).text()).not.toContain("Fabricated Street");
      await b.getByRole("button", { name: "Accept invitation" }).click();
      await expect(b.getByText("Fabricated Street 1, ring twice")).toBeVisible();
      await check(b, "gathering");
      expect(await (await b.request.get("/app/gatherings/" + gathering + "/calendar")).text()).toContain("LOCATION:Fabricated Street 1");
      await b.goto("/app/plans");
      await expect(b.getByText("Fabricated supper " + run)).toBeVisible();
      await check(b, "plans");
      await b.goto("/app/today");
      await check(b, "today");
      await b.goto("/app/gatherings");
      await check(b, "gatherings");
    });

    await test.step("12. The concierge is closed, on the screen and on the server", async () => {
      await a.goto("/app/concierge");
      await expect(a.getByText("Available soon.")).toBeVisible();
      await check(a, "concierge");
      await a.goto("/app/concierge/new");
      await expect(a).toHaveURL(/\/app\/concierge$/);
      // Asking the database directly, as Ada, is refused as well.
      expect(() =>
        fixture(`begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${idOf(ada)}","role":"authenticated"}';
          insert into public.concierge_requests (category, title) values ('dining', 'Fabricated')`),
      ).toThrow(/switched off|row-level security|not available|unavailable/i);
    });

    await test.step("13. Account: card, profile, privacy, settings, feedback and a copy of everything", async () => {
      for (const [path, name] of [["", "account"], ["/profile", "account-profile"], ["/privacy", "account-privacy"], ["/settings", "account-settings"], ["/install", "account-install"], ["/blocked", "account-blocked"], ["/password", "account-password"], ["/delete", "account-delete"]]) {
        await a.goto("/app/account" + path);
        await check(a, name);
      }
      await a.goto("/app/account/feedback?from=/app/network");
      await check(a, "account-feedback");
      await a.locator("textarea[name=body]").fill("Fabricated feedback " + run);
      await a.getByRole("button", { name: /Send/ }).last().click();
      await expect(a.getByText("Thank you.", { exact: false })).toBeVisible();
      const copy = await a.request.get("/app/account/export");
      expect(copy.status()).toBe(200);
      const text = await copy.text();
      expect(text).toContain("Hello Ben, fabricated hello from Ada.");
      expect(text).not.toContain("Hi Ada, fabricated reply."); // Ben's words are Ben's
      expect(text).not.toContain(ben.email);
    });

    await test.step("14. A report reaches the team as an excerpt, never as a conversation", async () => {
      await b.goto("/app/posts/" + post);
      await b.getByLabel("More").first().click();
      await b.getByRole("button", { name: "Report", exact: true }).first().click();
      const dialog = b.locator("dialog[open]");
      await dialog.locator("[name=reason]").selectOption("spam");
      await dialog.getByRole("button", { name: "Send report" }).click();
      await expect(dialog.locator(".notice.success, [role=status]").first()).toBeVisible();
      await section(admin, "Community");
      await expect(admin.getByText("Copied when it was reported").first()).toBeVisible();
      await check(admin, "room-community");
      expect((await command(admin, { action: "messages" })).status).toBe(400);
      expect(fixture("select has_table_privilege('circles_web', 'public.messages', 'select')").split("\n").pop()).toBe("f");
    });

    await test.step("15. The other sections of the review room", async () => {
      await section(admin, "Members");
      await expect(admin.getByRole("button", { name: new RegExp(ada.handle) })).toBeVisible();
      await check(admin, "room-members");
      await admin.getByRole("button", { name: new RegExp(ada.handle) }).click();
      await expect(admin.getByRole("heading", { level: 1, name: ada.name })).toBeVisible();
      await check(admin, "room-member");
      await section(admin, "Feedback");
      await expect(admin.getByText("Fabricated feedback " + run)).toBeVisible();
      await admin.locator(".card", { hasText: run }).getByText("Update", { exact: true }).click();
      await admin.locator(".card", { hasText: run }).getByLabel("Priority").selectOption("high");
      await check(admin, "room-feedback");
      await admin.locator(".card", { hasText: run }).getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Feedback updated.")).toBeVisible();
      await section(admin, "Figures");
      await expect(admin.getByRole("heading", { name: "Day by day" })).toBeVisible();
      await check(admin, "room-figures");
      await section(admin, "Security");
      await expect(admin.getByText("Last backup")).toBeVisible();
      await check(admin, "room-security");
      await admin.getByRole("button", { name: "Member sign-ins" }).click();
      await expect(admin.getByText("Invitation code refused").first()).toBeVisible();
      await check(admin, "room-signins");
      await admin.getByRole("button", { name: "Staff actions" }).click();
      await expect(admin.getByText("Made an invitation link").first()).toBeVisible();
      await section(admin, "Concierge");
      await expect(admin.getByText("No requests", { exact: true })).toBeVisible();
      await check(admin, "room-concierge");
      await section(admin, "Platform");
      await expect(admin.getByRole("switch", { name: "Private beta" })).toBeChecked();
      await check(admin, "room-platform");
    });

    await test.step("16. An announcement to one group, in Circles and by email", async () => {
      await admin.getByLabel("Title").fill("Fabricated news " + run);
      await admin.getByLabel("Text").fill("A fabricated announcement.");
      await admin.getByLabel("Group (optional)").fill(cohort);
      await admin.getByRole("button", { name: "Publish" }).click();
      await expect(admin.getByText("Announcement published.")).toBeVisible();
      await a.goto("/app/today");
      await a.getByRole("link", { name: new RegExp("Fabricated news " + run) }).click();
      await expect(a.getByText("A fabricated announcement.")).toBeVisible();
      await check(a, "announcement");
      await c.goto("/app/today");
      await expect(c.getByText("Fabricated news " + run)).toHaveCount(0);
    });

    await test.step("17. Switches work on the server, straight away", async () => {
      const flip = async (name: string, on: boolean) => {
        const control = admin.getByRole("switch", { name, exact: true });
        await control.click();
        if (on) await expect(control).toBeChecked();
        else await expect(control).not.toBeChecked();
      };
      await flip("Messages", false);
      await a.goto("/app/messages");
      await expect(a.getByText("Messages are switched off just now.", { exact: false })).toBeVisible();
      await flip("Messages", true);
      await flip("Maintenance", true);
      await a.goto("/app/today");
      await expect(a.getByRole("heading", { level: 1 })).not.toHaveText(/Good/);
      await check(a, "maintenance");
      await flip("Maintenance", false);
      // From beta to an ordinary network: one switch.
      await flip("Private beta", false);
      await a.goto("/app/today");
      await expect(a.getByRole("heading", { level: 1 })).toHaveText(/Good/);
      await expect(a.locator(".beta")).toHaveCount(0);
      await flip("Private beta", true);
    });

    await test.step("18. Blocking works both ways", async () => {
      await a.goto("/app/people/" + cy.handle);
      await a.getByLabel("More").first().click();
      await a.getByRole("button", { name: "Block", exact: true }).click();
      await expect(a).not.toHaveURL(new RegExp(cy.handle));
      await closed(a, "/app/people/" + cy.handle, cy.name);
      await closed(c, "/app/people/" + ada.handle, ada.name, "A fabricated pavilion");
      await a.goto("/app/account/blocked");
      await expect(a.getByText(cy.name)).toBeVisible();
      await a.getByRole("button", { name: /Unblock/ }).click();
      await expect(a.getByText(cy.name)).toHaveCount(0);
    });

    await test.step("19. A suspended member is paused; reinstated, everything is back", async () => {
      await section(admin, "Members");
      await admin.getByRole("button", { name: new RegExp(ben.handle) }).click();
      const access = admin.locator("form", { hasText: "Change access" });
      await access.locator("[name=change]").selectOption("suspend");
      await access.getByLabel("Note for the record").fill("Fabricated suspension.");
      await access.getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Membership updated.")).toBeVisible();
      await expect(admin.getByText("Suspended a member")).toBeVisible();
      await b.goto("/app/today");
      await expect(b).toHaveURL(/\/app\/paused$/);
      await check(b, "paused");
      await a.goto("/app/messages/" + conversation);
      await expect(a.getByText("This member isn't available on Circles right now.", { exact: false })).toBeVisible();
      await access.locator("[name=change]").selectOption("reinstate");
      await access.getByLabel("Note for the record").fill("Fabricated return.");
      await access.getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Reinstated a member")).toBeVisible();
      await b.goto("/app/today");
      await expect(b.getByRole("heading", { level: 1 })).toHaveText(/Good/);
    });

    await test.step("19a. Signing out leaves nothing private in the browser", async () => {
      const kept = () => b.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k.startsWith("circles.")));
      await b.goto("/app/search?q=Ada");
      // Remembered once the page has come to life, so wait for that before leaving.
      await expect.poll(kept).toContainEqual(expect.stringMatching(/^circles\.searches\./));
      await b.goto("/app/messages/" + conversation);
      // Typing before the page has come to life isn't seen by it yet, so type again until it is kept.
      await expect(async () => {
        await b.getByPlaceholder("Message").fill("");
        await b.getByPlaceholder("Message").fill("Fabricated unsent draft.");
        expect(await kept()).toContainEqual(expect.stringMatching(/^circles\.draft\.message\./));
      }).toPass({ timeout: 15_000 });
      expect(await kept()).toContainEqual(expect.stringMatching(/^circles\.searches\./));
      await b.goto("/app/account");
      await b.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(b.getByText("You're signed out.")).toBeVisible();
      await expect.poll(kept).toEqual([]);
      expect((await b.context().cookies()).filter((c) => c.name.includes("auth-token"))).toEqual([]);
      await b.goto("/app/messages/" + conversation);
      await expect(b).toHaveURL(/\/app\?next=/);
      await signIn(b, ben.email);
      await expect(b).toHaveURL(/\/app\/today$/);
    });

    await test.step("20. A new password by email, which signs out everywhere else", async () => {
      const other = await open(browser);
      await other.goto("/app/forgot");
      await check(other, "forgot");
      await other.locator("[name=email]").fill(ada.email);
      await other.getByRole("button", { name: /Send|Email/ }).click();
      await expect(other.getByRole("status").first()).toBeVisible();
      const sent = await email(ada.email, /password/i);
      const link = sent.html.match(/href="([^"]*\/app\/password[^"]*)"/)![1].replaceAll(/&(amp|#38);/g, "&");
      await other.goto(link.slice(link.indexOf("/app/password")));
      await check(other, "password");
      await other.locator("[name=password]").fill(password + "9");
      await other.getByRole("button", { name: "Save password" }).click();
      await expect(other).toHaveURL(/\/app(\/today|\?)/);
      await signIn(await open(browser), ada.email, password).then(() => {});
      await a.goto("/app/today");
      await expect(a).toHaveURL(/\/app\?next=/);
      await signIn(a, ada.email, password + "9");
      await expect(a).toHaveURL(/\/app\/today$/);
    });

    await test.step("21. Ending a membership, and a member deleting their own account", async () => {
      await section(admin, "Members");
      await admin.getByRole("button", { name: new RegExp(cy.handle) }).click();
      const access = admin.locator("form", { hasText: "Change access" });
      await access.locator("[name=change]").selectOption("revoke");
      await access.getByLabel("Note for the record").fill("Fabricated end.");
      await access.getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Ended a membership")).toBeVisible();
      await c.goto("/app/today");
      await expect(c).toHaveURL(/\/app(\?|\/paused|$)/);
      await signIn(c, cy.email);
      await expect(c).not.toHaveURL(/\/app\/today/);
      // Ninety days on, the daily check erases what is left of it, files included.
      const gone = idOf(cy);
      fixture(`update public.members set status_changed_at = now() - interval '91 days' where id = ${lit(gone)}; delete from intake.tasks`);
      expect((await a.request.get("/api/upkeep", { headers: { Authorization: "Bearer " + process.env.CRON_SECRET } })).status()).toBe(200);
      expect(fixture(`select count(*) from auth.users where id = ${lit(gone)}`)).toMatch(/(^|\n)0$/);
      const id = idOf(ben);
      await b.goto("/app/account/delete");
      await b.locator("[name=password]").fill(password);
      await b.locator("[name=confirm]").fill("DELETE");
      await b.getByRole("button", { name: "Delete my account" }).click();
      await expect(b.getByText("have been deleted", { exact: false })).toBeVisible();
      expect(fixture(`select (select count(*) from auth.users where id = ${lit(id)}) + (select count(*) from public.profiles where member_id = ${lit(id)})
        + (select count(*) from storage.objects where name like ${lit(id + "/%")})`).split("\n").pop()).toBe("0");
    });
    await test.step("22. Everything is lost, and comes back from the encrypted backup", async () => {
      const vault = process.env.BACKUP_TEST_DIR!;
      fixture("delete from intake.tasks where task in ('backup', 'photos')");
      // Earlier database backups go; the photo copies from step 21 stay, Ben's among them.
      for (const name of readdirSync(vault)) if (name.endsWith(".age")) rmSync(join(vault, name));
      const run = await a.request.get("/api/upkeep", { headers: { Authorization: "Bearer " + process.env.CRON_SECRET } });
      expect(run.status()).toBe(200);
      const file = join(vault, readdirSync(vault).find((name) => name.endsWith(".age"))!);
      // One encrypted copy per photo, and none of a photo that is gone, such as Ben's after he left.
      const photos = storedPhotos();
      const copies = (readdirSync(join(vault, "photos"), { recursive: true }) as string[]).filter((n) => n.endsWith(".age")).map((n) => n.slice(0, -4)).sort();
      expect(photos.length).toBeGreaterThan(2);
      expect(copies).toEqual(photos);
      expect(readFileSync(join(vault, "photos", copies[0] + ".age")).subarray(0, 21).toString()).toBe("age-encryption.org/v1");
      const sealed = readFileSync(file);
      for (const words of [ada.email, "fabricated hello", ada.handle]) expect(sealed.includes(words)).toBe(false);
      const before = everything();
      expect(before).toContain(ada.handle);
      disaster();
      await losePhotos();
      expect(everything()).not.toContain(ada.handle);
      expect(storedPhotos()).toEqual([]);
      rescue("restore", file);
      expect(everything()).toBe(before);
      rescue("photos", join(vault, "photos"), { RESTORE_SUPABASE_URL: process.env.SUPABASE_URL!, RESTORE_SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY! });
      expect(storedPhotos()).toEqual(photos);
      // Nobody was notified again, and nobody is still signed in. A new password by email opens it all.
      await a.goto("/app/today");
      await expect(a).toHaveURL(/\/app\?next=/);
      await signIn(a, ada.email, password + "9");
      await expect(a).not.toHaveURL(/\/app\/today/);
      fixture("truncate intake.buckets");
      await fetch("http://127.0.0.1:3382/reset");
      await a.goto("/app/forgot");
      await a.locator("[name=email]").fill(ada.email);
      await a.getByRole("button", { name: /Send|Email/ }).click();
      const link = (await email(ada.email, /password/i)).html.match(/href="([^"]*\/app\/password[^"]*)"/)![1].replaceAll(/&(amp|#38);/g, "&");
      await a.goto(link.slice(link.indexOf("/app/password")));
      await a.locator("[name=password]").fill(password + "8");
      await a.getByRole("button", { name: "Save password" }).click();
      await expect(a).toHaveURL(/\/app(\/today|\?)/);
      await a.goto("/app/people/" + ada.handle);
      await expect(a.getByText("Fabricated for a local test.")).toBeVisible();
      await a.goto("/app/posts/" + post);
      await expect(a.getByText("Fabricated note for", { exact: false }).first()).toBeVisible();
      await loaded(a.locator(".post img").first());
    });
    expect(problems).toEqual([]);
  } finally {
    await Promise.all(contexts.map((x) => x.close()));
  }
});
