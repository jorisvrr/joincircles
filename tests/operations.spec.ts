import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import postgres from "postgres";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { example } from "./example";
import { totp } from "./totp.mjs";
import { capture, check, code, disaster, emails, everything, fixture, idOf, password, rescue, reset, room, secret } from "./shared";

const vault = process.env.BACKUP_TEST_DIR!;
/** The database backups; photo copies, if a member platform left photos behind, sit beside them in a folder. */
const backups = () => readdirSync(vault).filter((name) => name.endsWith(".age"));
test.beforeEach(async () => {
  await reset();
  rmSync(vault, { recursive: true, force: true });
});
async function submit(request: APIRequestContext, email = "river@example.invalid", noticeVersion?: string) {
  const data = example();
  data.answers.email = email;
  if (noticeVersion) data.noticeVersion = noticeVersion as typeof data.noticeVersion;
  const res = await request.post("/api/applications", { data, headers: { Origin: "http://127.0.0.1:3381" } });
  expect(res.status()).toBe(200);
  const id = fixture(`select id from intake.applications where email='${email}'`);
  /* Both first emails have been tried before a test looks further. */
  await expect
    .poll(() => fixture(`select count(*) from intake.emails where application_id='${id}' and state<>'sending'`))
    .toBe("2");
  return id;
}
const upkeep = async (request: APIRequestContext, authorization = "Bearer " + process.env.CRON_SECRET) =>
  (await request.get("/api/upkeep", { headers: { Authorization: authorization } })).status();
/** Makes tasks due again, as if time had passed. */
const later = () =>
  fixture("update intake.tasks set done_at=done_at-interval '8 days',tried_at=tried_at-interval '8 days'");
const sent = async (prefix: string) => (await emails()).filter((e) => e.key.startsWith(prefix));
const accepted = async () =>
  (await emails()).filter((e) => e.subject === "Welcome to Circles." && !e.refused);
/** A delivery report as Resend signs it. */
async function report(
  request: APIRequestContext,
  type: string,
  tags: Record<string, string>,
  { key = process.env.RESEND_WEBHOOK_SECRET!, age = 0, tamper = "" } = {},
) {
  const body = JSON.stringify({ type, data: { email_id: "x", to: ["river@example.invalid"], tags } });
  const time = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", Buffer.from(key.slice(6), "base64")).update(`msg.${time}.${body}`).digest("base64");
  const res = await request.post("/api/email-events", {
    data: Buffer.from(body + tamper),
    headers: { "Content-Type": "application/json", "svix-id": "msg", "svix-timestamp": time, "svix-signature": "v1,AAAA v1," + signature },
  });
  return res.status();
}
async function signIn(page: Page) {
  await page.goto(room);
  await password(page);
  await code(page, totp(await secret(page)));
  await expect(page.getByRole("heading", { name: "Applications", exact: true })).toBeVisible();
}
const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
/** Back to the list of applications, from anywhere in the room. */
const list = (page: Page) => page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Applications" }).click();
const log = async (page: Page) => {
  await page.getByRole("button", { name: "Security", exact: true }).click();
  await page.getByRole("button", { name: "Review room", exact: true }).click();
};
const row = (page: Page, name: string) => page.locator(".emails li").filter({ hasText: name });

test("approving sends one acceptance email, after the decision is saved", async ({ page, request }, info) => {
  const id = await submit(request);
  await signIn(page);
  await page.getByText("River Example").click();
  await expect(row(page, "Confirmation")).toContainText("Sent");
  await expect(row(page, "Acceptance")).toHaveCount(0);
  await expect(page.getByText("Saving sends nothing to the applicant")).toBeVisible();
  await page.getByLabel("Review status").selectOption("Approved");
  await page.getByRole("radio", { name: /Approve, access later/ }).check();
  await expect(page.getByText("access opens in early 2027. No account is created yet.")).toBeVisible();
  await check(page);
  await capture(page, info.project.name + "-approving");
  await press(page, "Approve and send email");
  await expect(page.getByText("Approved. The acceptance email has been sent.")).toBeVisible();
  await expect(row(page, "Acceptance")).toContainText(/Sent \d/);
  await check(page);
  await capture(page, info.project.name + "-approved");

  const [email, ...more] = await accepted();
  expect(more).toHaveLength(0);
  expect(email.to).toEqual(["river@example.invalid"]);
  expect(email.text).toMatch(/^You’re in\.\n\nHi River,\n/);
  expect(email.text).toContain("your application to Circles has been approved.");
  expect(email.text).toContain("Your access opens: Early 2027");
  expect(email.text).toContain("hello@example.invalid");
  expect(email.html).not.toContain(process.env.REVIEW_PATH);

  /* A note on an approved application, or approving again later, sends nothing. */
  await page.getByLabel("Private note").fill("Met in Delft");
  await press(page, "Save review");
  await expect(page.getByText("Review saved.")).toBeVisible();
  await page.getByLabel("Review status").selectOption("Waitlisted");
  await press(page, "Save review");
  await expect(page.locator(".who .pill")).toHaveText("Waitlisted");
  await expect(row(page, "Acceptance").getByRole("button")).toHaveCount(0);
  await page.getByLabel("Review status").selectOption("Approved");
  await page.getByRole("radio", { name: /Approve, access later/ }).check();
  await press(page, "Save review");
  await expect(page.getByText("went out before and wasn’t sent again.")).toBeVisible();
  expect(await accepted()).toHaveLength(1);

  /* Deliberately again: two presses, and not twice within a minute. */
  const again = row(page, "Acceptance").getByRole("button");
  await again.click();
  await expect(again).toHaveText(/^Confirm: send again/);
  await again.click();
  await expect(page.getByRole("alert").filter({ hasText: "changed in the meantime" })).toBeVisible();
  fixture("update intake.emails set updated_at=now()-interval '5 minutes'");
  await again.click();
  await again.click();
  await expect(page.getByText("Acceptance email sent.")).toBeVisible();
  expect(await accepted()).toHaveLength(2);

  /* Delivery reports count for the newest email only. */
  const tags = { application: id, kind: "acceptance" };
  expect(await report(request, "email.bounced", { ...tags, round: "1" })).toBe(200);
  expect(await report(request, "email.delivered", { ...tags, round: "2" })).toBe(200);
  await list(page);
  await expect(page.getByRole("heading", { name: "Applications", exact: true })).toBeVisible();
  await expect(page.getByText("Email not delivered")).toHaveCount(0);
  await page.getByText("River Example").click();
  await expect(row(page, "Acceptance")).toContainText(/Delivered \d/);
  await log(page);
  await expect(page.locator(".activity li", { hasText: "Sent an email again" }).first()).toContainText("Acceptance");
});

test("an approval that can't be saved sends nothing, and a failed email is sent later", async ({ page, request }, info) => {
  const id = await submit(request, "bounce@example.invalid");
  await signIn(page);
  await page.getByText("River Example").click();
  const approve = async () => {
    await page.getByLabel("Review status").selectOption("Approved");
  await page.getByRole("radio", { name: /Approve, access later/ }).check();
    await press(page, "Approve and send email");
  };
  /* Someone else changed it first. */
  fixture("update intake.applications set updated_at=now()");
  await approve();
  await expect(page.getByRole("alert").filter({ hasText: "changed in the meantime" })).toBeVisible();
  expect(fixture("select status from intake.applications")).toBe("Received");
  expect(await sent(id + "-acceptance")).toHaveLength(0);

  await list(page);
  await page.getByRole("button", { name: "River Example" }).click();
  await approve();
  await expect(page.getByText("the acceptance email couldn’t go out")).toBeVisible();
  await expect(row(page, "Acceptance")).toContainText("Couldn’t be sent");
  expect(fixture("select status from intake.applications")).toBe("Approved");
  await check(page);
  await capture(page, info.project.name + "-email-failed");

  /* The regular check sends it, with the same key, so it can never arrive twice. */
  fixture("update intake.emails set updated_at=now()-interval '1 day'");
  expect(await upkeep(request)).toBe(200);
  expect(await accepted()).toHaveLength(1);
  expect(new Set((await sent(id + "-acceptance")).map((e) => e.key)).size).toBe(1);
  expect(fixture("select count(*) from intake.emails where state='sent'")).toBe("3");
  expect(await upkeep(request)).toBe(200);
  expect(await accepted()).toHaveLength(1);
});

test("an email reserved just before a crash still goes out, unless the approval was withdrawn", async ({ request }) => {
  const id = await submit(request);
  const reserve = (minutes: number) =>
    fixture(`insert into intake.emails(application_id,kind,updated_at) values('${id}','acceptance',now()-interval '${minutes} minutes')
      on conflict(application_id,kind) do update set state='sending',updated_at=excluded.updated_at`);
  fixture("update intake.applications set status='Waitlisted'");
  reserve(60);
  await upkeep(request);
  expect(await accepted()).toHaveLength(0);
  fixture("update intake.applications set status='Approved'");
  reserve(1);
  await upkeep(request);
  expect(await accepted()).toHaveLength(0);
  reserve(60);
  await upkeep(request);
  expect(await accepted()).toHaveLength(1);

  /* Applications approved before this existed get nothing by themselves. */
  fixture("delete from intake.emails where kind='acceptance'");
  await fetch("http://127.0.0.1:3382/reset");
  await upkeep(request);
  expect(await accepted()).toHaveLength(0);
});

test("delivery reports need a valid, recent signature", async ({ page, request }, info) => {
  const id = await submit(request);
  const tags = { application: id, kind: "confirmation", round: "1" };
  const state = () => fixture("select state from intake.emails where kind='confirmation'");
  expect(await report(request, "email.bounced", tags, { key: "whsec_" + "A".repeat(32) })).toBe(401);
  expect(await report(request, "email.bounced", tags, { age: 600 })).toBe(401);
  expect(await report(request, "email.bounced", tags, { tamper: " " })).toBe(401);
  expect((await request.post("/api/email-events", { data: { type: "email.bounced" } })).status()).toBe(401);
  expect(state()).toBe("sent");
  /* Events without our tags, or of another kind, are accepted and ignored. */
  expect(await report(request, "email.opened", tags)).toBe(200);
  expect(await report(request, "email.bounced", {})).toBe(200);
  expect(state()).toBe("sent");

  expect(await report(request, "email.delivery_delayed", tags)).toBe(200);
  expect(state()).toBe("delayed");
  expect(await report(request, "email.bounced", tags)).toBe(200);
  expect(await report(request, "email.bounced", tags)).toBe(200);
  expect(await report(request, "email.delivered", tags)).toBe(200);
  expect(state()).toBe("bounced");
  const alerts = await sent("alert-undelivered");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].html + alerts[0].text).not.toMatch(/River|river@/);

  await signIn(page);
  await expect(page.getByText("Email not delivered")).toBeVisible();
  await check(page);
  await capture(page, info.project.name + "-undelivered");
  await page.getByText("River Example").click();
  await expect(row(page, "Confirmation")).toContainText("The address refused it.");
  await expect(row(page, "Confirmation").getByRole("button")).toHaveCount(0);
});

test("the schedule deletes after 12 months, makes a backup and reports, once", async ({ page, request }) => {
  for (const wrong of ["", "Bearer ", "Bearer undefined", "Bearer " + process.env.CRON_SECRET + "x"])
    expect(await upkeep(request, wrong)).toBe(404);
  expect(fixture("select count(*) from intake.tasks")).toBe("0");

  const kept = await submit(request, "kept@example.invalid", "2026-12-21");
  const old = await submit(request, "old@example.invalid");
  const age = (id: string, value: string) =>
    fixture(`update intake.applications set created_at=now()-interval '${value}' where id='${id}'`);
  fixture(`insert into intake.history(application_id,reviewer,previous,status,note) values('${old}','${idOf()}','Received','Declined','x')`);
  age(kept, "11 months 20 days");
  age(old, "12 months");
  expect((await Promise.all([upkeep(request), upkeep(request)])).sort()).toEqual([200, 200]);
  expect(fixture("select id from intake.applications")).toBe(kept);
  expect(fixture("select count(*) from intake.history")).toBe("0");
  expect(fixture(`select count(*) from intake.emails where application_id='${old}'`)).toBe("0");
  expect(fixture("select action||' '||detail from intake.audit")).toBe("applications.expired 1 application");
  expect(backups()).toHaveLength(1);
  const [weekly, ...more] = await sent("summary-");
  expect(more).toHaveLength(0);
  expect(weekly.to).toEqual(["founder@example.invalid"]);
  expect(weekly.text).toContain("Deleted within a month: 1, 12 months after arriving");
  expect(weekly.text).toContain("Everything is working.");
  expect(weekly.text).not.toMatch(/River|kept@/);
  expect(await sent("alert-")).toHaveLength(0);

  /* Nothing is due any more, so a next run only checks. */
  expect(await upkeep(request)).toBe(200);
  expect(backups()).toHaveLength(1);
  later();
  expect(await upkeep(request)).toBe(200);
  expect(fixture("select count(*) from intake.applications")).toBe("1");

  await signIn(page);
  await expect(page.getByText(/^Last backup/)).toBeVisible();
  await log(page);
  await expect(page.locator(".activity li", { hasText: "Deleted after 12 months" })).toContainText("Automatic");
});

test("a backup opens only with the private key and restores everything", async ({ request }) => {
  await submit(request);
  fixture("update intake.applications set projects='Zoë’s “atlas” 東京\n=1+1',status='Approved'");
  fixture(`insert into intake.history(application_id,reviewer,previous,status,note) select id,'${idOf()}','Received','Approved','A note' from intake.applications`);
  fixture("insert into intake.audit(action) values('session.started'),('session.started')");
  expect(await upkeep(request)).toBe(200);
  const file = join(vault, backups()[0]);
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 21).toString()).toBe("age-encryption.org/v1");
  expect(bytes.includes("river@")).toBe(false);
  const report = rescue("check", file);
  expect(report).toMatch(/applications +1\n/);
  expect(report).toMatch(/audit +2\n/);
  expect(report).toMatch(/public\.members +\d+\n/);
  expect(report).not.toMatch(/River|river@|atlas/);
  const other = execFileSync("node", ["-e", 'import("age-encryption").then((a)=>a.generateX25519Identity()).then(console.log)'], { encoding: "utf8" }).trim();
  expect(() => rescue("check", file, { BACKUP_PRIVATE_KEY: other })).toThrow(/doesn't open this file/);

  const before = everything();
  expect(before).toContain("東京");
  /* It refuses to mix with what is there. */
  expect(() => rescue("restore", file)).toThrow(/already has rows/);
  expect(everything()).toBe(before);
  const passwords = fixture("select string_agg(format('update auth.users set encrypted_password=%L where id=%L', encrypted_password, id), ';') from auth.users");
  disaster();
  try {
    rescue("restore", file);
    expect(everything()).toBe(before);
    fixture("insert into intake.audit(action) values('session.started')");
    expect(fixture("select count(*) from intake.audit")).toBe("3");
    /* A backup never holds a password, so nobody can sign in with an old one. */
    expect(fixture("select count(*) from auth.users where coalesce(encrypted_password,'')<>''")).toBe("0");
  } finally {
    fixture(passwords);
  }
});

test("problems are reported once, without personal details", async ({ request }) => {
  await submit(request);
  /* The storage fails, then works again. */
  mkdirSync(join(vault, ".."), { recursive: true });
  execFileSync("touch", [vault]);
  try {
    expect(await upkeep(request)).toBe(200);
    expect(await sent("alert-backup")).toHaveLength(0);
    for (const attempts of ["2", "3"]) {
      fixture("update intake.tasks set tried_at=now()-interval '11 minutes' where task='backup'");
      expect(await upkeep(request)).toBe(200);
      expect(fixture("select attempts from intake.tasks where task='backup' and done_at is null")).toBe(attempts);
      expect(await sent("alert-backup")).toHaveLength(1);
    }
  } finally {
    rmSync(vault, { force: true });
  }
  fixture("update intake.tasks set tried_at=now()-interval '11 minutes' where task='backup'");
  expect(await upkeep(request)).toBe(200);
  expect(backups()).toHaveLength(1);
  expect(fixture("select attempts from intake.tasks where task='backup'")).toBe("0");

  /* Refused submissions are only counted; enough of them raise an alert. */
  const headers = { Origin: "http://127.0.0.1:3381" };
  const post = (data: object) => request.post("/api/applications", { data, headers }).then((r) => r.status());
  fixture("truncate intake.buckets");
  for (let i = 0; i < 5; i++) expect(await post({ ...example(), formVersion: 9 })).toBe(400);
  expect(await post({ ...example(), companyFax: "x" })).toBe(400);
  await expect
    .poll(() => fixture("select string_agg(kind||total,',' order by kind) from intake.problems"))
    .toBe("bot1,rejected5");
  await upkeep(request);
  expect(await sent("alert-rejected")).toHaveLength(1);

  /* The database stops answering the website. */
  fixture("revoke execute on function intake.vitals() from circles_web");
  try {
    expect(await upkeep(request)).toBe(503);
    expect(await upkeep(request)).toBe(503);
    expect(await sent("alert-database")).toHaveLength(1);
  } finally {
    fixture("grant execute on function intake.vitals() to circles_web");
  }
  for (const alert of await sent("alert-")) {
    expect(alert.to).toEqual(["founder@example.invalid"]);
    expect(alert.html + alert.text).not.toMatch(/River|river@/);
    expect(alert.html + alert.text).not.toContain(process.env.REVIEW_PATH);
  }
});

test("the backup login can read and nothing else", async ({ request }) => {
  const id = await submit(request);
  const copy = postgres(process.env.BACKUP_DATABASE_URL!, { max: 1 });
  const web = postgres(process.env.DATABASE_URL!, { max: 1 });
  const refused = (query: Promise<unknown>) => expect(query).rejects.toThrow(/permission denied|Forbidden/);
  try {
    expect(await copy`select id from intake.applications`).toHaveLength(1);
    for (const query of [
      "update intake.applications set status='Approved'",
      "delete from intake.applications",
      "insert into intake.admins values(gen_random_uuid())",
      "update intake.emails set state='failed'",
      "delete from intake.audit",
      "select * from intake.buckets",
      "select intake.expire()",
      "select intake.receive(gen_random_uuid(),repeat('0',64),'{}',1,'2026-12-22',false)",
      "create table intake.x()",
    ])
      await refused(copy.unsafe(query));
    /* The website can add to these through functions, not read or change them. */
    for (const query of [
      "select * from intake.tasks",
      "select * from intake.problems",
      "update intake.emails set state='sent'",
      `select intake.repeat_email('${id}','confirmation')`,
    ])
      await refused(web.unsafe(query));
    expect((await web`select intake.claim_email(request_id,'acceptance') from intake.applications`)).toHaveLength(0);
    const rid = fixture("select request_id from intake.applications");
    expect((await web`select intake.claim_email(${rid},'acceptance') as id`)[0].id).toBeNull();
  } finally {
    await copy.end();
    await web.end();
  }
});

test("an outside monitor gets a plain answer and nothing more", async ({ request }) => {
  const answer = await request.get("/api/up");
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toEqual({ ok: true });
  expect(answer.headers()["cache-control"]).toBe("no-store");
});
