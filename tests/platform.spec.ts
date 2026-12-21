/**
 * The member platform, end to end, against the local Supabase stack (Auth, Realtime, Storage and
 * Postgres with row-level security). Everyone here is fabricated: a founder, two applicants who
 * become members, a pending applicant, a member who is suspended and an anonymous visitor.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { application, emailedLink, fixture } from "./fixture";

const password = "Fabricated-" + Math.random().toString(36).slice(2, 10) + "1";

async function axe(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity),
    undefined,
    { timeout: 10_000 },
  );
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}
async function capture(page: Page, name: string) {
  if (process.env.CAPTURE)
    await page.screenshot({ path: "docs/screenshots/platform-" + test.info().project.name + "-" + name + ".png", fullPage: false });
}

type Person = { name: string; email: string; handle: string; app: string };
function person(first: string, run: string): Person {
  const email = `${first.toLowerCase()}-${run}@example.test`;
  return { name: `${first} Example`, email, handle: `${first.toLowerCase()}_${run}`, app: application(`${first} Example`, email) };
}

const section = (admin: Page, name: string) =>
  admin.getByRole("navigation", { name: "Sections" }).getByRole("button", { name }).click();

/** Founder dashboard: approve the application and make the invitation link. */
async function approveAndInvite(admin: Page, who: Person) {
  await section(admin, "Applications");
  await admin.getByRole("button", { name: new RegExp(who.email) }).click();
  await expect(admin.getByRole("heading", { level: 1, name: who.name })).toBeVisible();
  await admin.getByLabel("Review status").selectOption("Approved");
  await admin.getByLabel("Private note").fill("Fabricated approval for a local test.");
  await admin.getByRole("button", { name: "Save review" }).click();
  await expect(admin.getByText("Review saved.")).toBeVisible();
  await admin.getByRole("button", { name: "Invite to Circles" }).click();
  const link = (await admin.locator(".link-box code").textContent())!.trim();
  expect(link).toMatch(/\/join\/[A-Za-z0-9_-]{43}$/);
  return link;
}

/** The invited person: invitation link → email → password → profile → Circles. */
async function join(page: Page, who: Person, link: string) {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Welcome, " + who.name.split(" ")[0] + "." })).toBeVisible();
  const sent = Date.now();
  await page.getByRole("button", { name: "Email my link" }).click();
  await expect(page.getByText(/^Sent\./)).toBeVisible();
  await page.goto(await emailedLink(who.email, sent));
  await expect(page).toHaveURL(/\/activate$/);
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=confirm]").fill(password);
  await page.locator("[name=terms]").check();
  await page.getByRole("button", { name: "Activate membership" }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.locator("[name=full_name]")).toHaveValue(who.name);
  if (who.handle.startsWith("ada")) await capture(page, "welcome");
  await page.locator("[name=handle]").fill(who.handle.toUpperCase());
  await expect(page.locator("#handle-hint")).toHaveText("Available");
  await page.getByRole("button", { name: "Enter Circles" }).click();
  await expect(page).toHaveURL(/\/today\?welcome=1$/);
  await expect(page.getByText("Welcome to Circles")).toBeVisible();
}

async function signIn(page: Page, email: string, secret = password) {
  await page.goto("/sign-in");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("the membership journey and the member platform, across accounts", async ({
  browser,
  baseURL,
  viewport,
  isMobile,
  hasTouch,
}, info) => {
  test.setTimeout(300_000);
  fixture("truncate intake.buckets");
  const run = (info.project.name === "chrome" ? "c" : "w") + Math.random().toString(36).slice(2, 7);
  const contexts: BrowserContext[] = [];
  const open = async (b: Browser) => {
    const context = await b.newContext({ baseURL, viewport, isMobile, hasTouch, reducedMotion: "reduce" });
    contexts.push(context);
    return context.newPage();
  };
  try {
    const ada = person("Ada", run);
    const ben = person("Ben", run);
    const cy = person("Cy", run);

    await test.step("1. An anonymous visitor sees nothing of the network", async () => {
      const visitor = await open(browser);
      for (const path of ["/today", "/people/" + ada.handle, "/messages", "/concierge"]) {
        await visitor.goto(path);
        await expect(visitor).toHaveURL(/\/sign-in\?next=/);
      }
      // No token for a cross-site caller, and none for a signed-out page on this origin.
      expect((await visitor.request.get("/api/session")).status()).toBe(403);
      expect(await visitor.evaluate(() => fetch("/api/session").then((r) => r.status))).toBe(401);
      const manifest = await (await visitor.request.get("/manifest.webmanifest")).json();
      expect(manifest).toMatchObject({ start_url: "/today", display: "standalone" });
      await visitor.goto("/join/" + "x".repeat(43));
      await expect(visitor.getByRole("heading", { name: "This link has closed." })).toBeVisible();
      await axe(visitor);
    });

    const admin = await open(browser);
    let adaLink = "";
    let benLink = "";
    await test.step("2. The founder reviews: two approved and invited, one left pending", async () => {
      await admin.goto("/admin");
      await admin.locator("[name=email]").fill("reviewer@example.invalid");
      await admin.locator("[name=password]").fill(process.env.TEST_PASSWORD!);
      await admin.getByRole("button", { name: "Sign in" }).click();
      await expect(admin.getByRole("navigation", { name: "Sections" })).toBeVisible();
      adaLink = await approveAndInvite(admin, ada);
      await capture(admin, "invitation");
      benLink = await approveAndInvite(admin, ben);
      // The pending applicant can't be invited, from the dashboard or by calling the API directly.
      await section(admin, "Applications");
      await admin.getByRole("button", { name: new RegExp(cy.email) }).click();
      await expect(admin.getByRole("heading", { level: 1, name: cy.name })).toBeVisible();
      await expect(admin.getByRole("button", { name: "Invite to Circles" })).toHaveCount(0);
      const forced = await admin.evaluate(async (id) => {
        const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "invite", id }) });
        return { status: r.status, body: await r.json() };
      }, cy.app);
      expect(forced).toEqual({ status: 403, body: { error: "Approve the application first" } });
    });

    const a = await open(browser);
    const b = await open(browser);
    await test.step("3. Both accept: verified email, password, profile and a unique @handle", async () => {
      await join(a, ada, adaLink);
      await capture(a, "today");
      await axe(a);
      // An invitation link works once.
      await a.goto(adaLink);
      await expect(a.getByRole("heading", { name: "This link has closed." })).toBeVisible();
      await join(b, ben, benLink);
    });

    await test.step("4. Handles are unique in any case, and the founder's is reserved", async () => {
      await a.goto("/account/profile");
      await a.locator("[name=handle]").fill(ben.handle.toUpperCase());
      await expect(a.locator("#handle-hint")).toHaveText("Already taken. Try another.");
      await a.locator("[name=handle]").fill("joris");
      await expect(a.locator("#handle-hint")).toHaveText(/reserved|taken/);
      await a.locator("[name=handle]").fill(ada.handle);
      await expect(a.locator("#handle-hint")).toHaveText("This is your handle");
    });

    await test.step("5. Search finds members by @handle; a connection is requested and accepted", async () => {
      await a.goto("/search?q=" + encodeURIComponent("@" + ben.handle));
      await a.getByRole("link", { name: new RegExp(ben.name) }).first().click();
      await expect(a).toHaveURL(new RegExp("/people/" + ben.handle));
      await a.getByRole("button", { name: "Connect" }).click();
      await expect(a.getByText(/Requested|Request sent/i).first()).toBeVisible();
      await b.goto("/network?view=requests");
      await b.getByRole("button", { name: "Accept" }).first().click();
      await expect(b.getByRole("button", { name: "Accept" })).toHaveCount(0);
      await b.goto("/people/" + ada.handle);
      await expect(b.getByRole("link", { name: "Message", exact: true })).toBeVisible();
      await capture(b, "profile");
      await axe(b);
    });

    let conversation = "";
    await test.step("6. A message arrives live, with read state, in both directions", async () => {
      await b.goto("/network");
      await expect(b.getByRole("link", { name: "Messages", exact: true }).first()).toBeVisible();
      await b.waitForTimeout(1500); // let the Realtime subscription settle
      await a.goto("/messages/new?to=" + ben.handle);
      await a.locator("textarea[name=body]").fill("Hello Ben, fabricated hello from Ada.");
      await a.getByRole("button", { name: "Send" }).click();
      await expect(a).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
      conversation = a.url().split("/").pop()!;
      // Realtime: Ben's Messages button gains its dot without a reload.
      await expect(b.getByRole("link", { name: "Messages, unread" }).first()).toBeVisible({ timeout: 15_000 });
      await b.goto("/messages/" + conversation);
      await expect(b.getByText("Hello Ben, fabricated hello from Ada.")).toBeVisible();
      await b.getByPlaceholder("Message").fill("Hi Ada, fabricated reply.");
      await b.getByRole("button", { name: "Send" }).click();
      await expect(a.getByText("Hi Ada, fabricated reply.")).toBeVisible({ timeout: 15_000 });
      await capture(a, "thread");
      await axe(a);
    });

    let gathering = "";
    await test.step("7. A gathering: the place stays private until a guest is confirmed", async () => {
      await a.goto("/gatherings/new");
      await a.locator("[name=title]").fill("Fabricated supper " + run);
      await a.locator("[name=summary]").fill("A fabricated supper for a local test.");
      await a.locator("[name=capacity]").fill("4");
      const start = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) + "T19:00";
      await a.locator("[name=starts_at]").fill(start);
      await a.locator("[name=area]").fill("Oud-Zuid");
      await a.locator("[name=place]").fill("Fabricated Street 1, ring twice");
      await a.locator("label.chip", { hasText: "Invite only" }).click();
      await a.getByRole("button", { name: "Publish" }).click();
      await expect(a.getByText("Published.")).toBeVisible();
      gathering = a.url().split("/").pop()!.split("?")[0];
      await a.locator("label.row", { hasText: ben.name }).click();
      await a.getByRole("button", { name: "Invite 1" }).click();
      await expect(a.getByText("Invited 1.", { exact: false })).toBeVisible();
      await expect(a.getByText("Invited and yet to answer: " + ben.name)).toBeVisible();
      await b.goto("/gatherings/" + gathering);
      await expect(b.getByText("Fabricated Street 1")).toHaveCount(0);
      await b.getByRole("button", { name: "Accept invitation" }).click();
      await expect(b.getByText("Fabricated Street 1, ring twice")).toBeVisible();
      await capture(b, "gathering");
      const calendar = await b.request.get("/gatherings/" + gathering + "/calendar");
      expect(await calendar.text()).toContain("Fabricated Street 1");
      await b.goto("/plans");
      await expect(b.getByText("Fabricated supper " + run)).toBeVisible();
    });

    await test.step("8. A post with a mention notifies the member it names", async () => {
      await a.goto("/network");
      await a.getByPlaceholder("Share something with members…").fill("Fabricated note for @" + ben.handle + " " + run);
      await a.getByRole("button", { name: "Share", exact: true }).click();
      await expect(a.locator(".post").getByText("Fabricated note for @" + ben.handle)).toBeVisible();
      await capture(a, "network");
      await b.goto("/notifications");
      await expect(b.getByText(/mentioned you/)).toBeVisible();
      await axe(b);
    });

    let request = "";
    await test.step("9. The concierge: request, a human reply, a proposal accepted into Plans", async () => {
      await a.goto("/concierge/new");
      await a.locator("label.chip", { hasText: "Dining" }).click();
      await expect(a.getByRole("radio", { name: "Dining" })).toBeChecked();
      await a.locator("[name=title]").fill("Fabricated table " + run);
      await a.locator("[name=details]").fill("A quiet table, fabricated for a local test.");
      await a.getByRole("button", { name: "Send to the team" }).click();
      await expect(a).toHaveURL(/\/concierge\/[0-9a-f-]{36}/);
      request = a.url().split("/").pop()!.split("?")[0];
      await expect(a.getByText("Submitted").first()).toBeVisible();

      await section(admin, "Concierge");
      await admin.getByRole("button", { name: new RegExp("Fabricated table " + run) }).click();
      await admin.getByLabel("Reply to the member").fill("Fabricated reply from the concierge team.");
      await admin.getByRole("button", { name: "Send reply" }).click();
      await expect(admin.getByText("Reply sent.")).toBeVisible();
      await admin.getByText("Propose an arrangement").click();
      await admin.getByLabel("Title").fill("Fabricated dinner, 20:00");
      await admin.getByLabel("Starts (Amsterdam)").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) + "T20:00");
      await admin.getByRole("button", { name: "Send proposal" }).click();
      await expect(admin.getByText("Proposal sent.", { exact: false })).toBeVisible();
      await admin.getByLabel("Add a note").fill("Fabricated internal note.");
      await admin.getByRole("button", { name: "Add note" }).click();
      await expect(admin.getByText("Fabricated internal note.")).toBeVisible();
      await capture(admin, "concierge");

      await a.goto("/concierge/" + request);
      await expect(a.getByText("Fabricated reply from the concierge team.")).toBeVisible();
      await expect(a.getByText("Fabricated internal note.")).toHaveCount(0);
      await a.getByRole("button", { name: "Accept" }).click();
      await expect(a.getByRole("button", { name: "Accept" })).toHaveCount(0);
      await expect(a.getByText("Confirmed").first()).toBeVisible();
      await a.goto("/plans");
      await expect(a.getByText("Fabricated dinner, 20:00")).toBeVisible();
      await capture(a, "plans");
    });

    await test.step("10. Private conversations stay private, even from staff", async () => {
      // The dashboard has no command for reading messages, and the web role can't select them.
      const reply = await admin.evaluate(async () => {
        const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "messages" }) });
        return r.status;
      });
      expect(reply).toBe(400);
      expect(fixture(`select has_table_privilege('circles_web', 'public.messages', 'select')`)).toBe("f");
      expect(fixture(`select count(*) from admin.actions where target_kind = 'message'`)).toBe("0");
    });

    await test.step("11. A suspended member is paused and disappears from the network", async () => {
      await section(admin, "Members");
      await admin.getByRole("button", { name: new RegExp("@" + ben.handle) }).click();
      await admin.getByLabel("Change").selectOption("suspend");
      await admin.getByLabel("Note for the record").fill("Fabricated suspension for a local test.");
      await admin.getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Membership updated.")).toBeVisible();
      await expect(admin.getByText("member.suspend")).toBeVisible();
      await b.goto("/today");
      await expect(b).toHaveURL(/\/paused$/);
      await a.goto("/search?q=" + encodeURIComponent("@" + ben.handle));
      await expect(a.getByRole("link", { name: new RegExp(ben.name) })).toHaveCount(0);
      await section(admin, "Overview");
      await expect(admin.getByText("Staff actions")).toBeVisible();
      await expect(admin.getByText("member.invited").first()).toBeVisible();
      await capture(admin, "overview");
      await axe(admin);
    });

    await test.step("12. Everything persists across signing out and back in", async () => {
      await a.goto("/account");
      await a.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(a).toHaveURL(/\/sign-in/);
      await a.goto("/today");
      await expect(a).toHaveURL(/\/sign-in\?next=/);
      await signIn(a, ada.email, "wrong-password-1");
      await expect(a.getByText("That email and password don't match a membership.")).toBeVisible();
      await signIn(a, ada.email);
      await expect(a).toHaveURL(/\/today$/);
      await a.goto("/messages/" + conversation);
      await expect(a.getByText("Hi Ada, fabricated reply.")).toBeVisible();
      // Ben is suspended: the history stays, closed for replies.
      await expect(a.getByText("This member isn't available on Circles right now.", { exact: false })).toBeVisible();
      await a.goto("/plans");
      await expect(a.getByText("Fabricated dinner, 20:00")).toBeVisible();
      await a.goto("/people/" + ada.handle);
      await expect(a.getByText("Fabricated note for @" + ben.handle)).toBeVisible();
    });
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
