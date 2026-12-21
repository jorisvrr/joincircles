import { test } from "node:test";
import assert from "node:assert/strict";
import { blockers, intake, isRoom, launch, mailGaps, ready, upkeepGaps } from "../lib/server/config";
test("collection stays closed across misconfigured environments", () => {
  Object.assign(process.env, {
    VERCEL_ENV: "production",
    DATA_ENV: "production",
    DATABASE_CA: "fixture",
    RATE_SECRET: crypto.randomUUID(),
    SUPABASE_URL: "https://project.invalid",
    SUPABASE_PUBLISHABLE_KEY: "fixture",
    INTAKE: "live",
    PRIVACY_APPROVED: "no",
    REVIEW_PATH: "quiet-place-4711",
    PRIVACY_CONTROLLER: "Example",
    PRIVACY_ADDRESS: "Example City",
    PRIVACY_EMAIL: "privacy@example.invalid",
    DATABASE_URL: "postgres://circles_web.project@pooler.invalid/postgres",
  });
  assert.equal(intake(), "closed");
  assert.deepEqual(blockers(), ["PRIVACY_APPROVED"]);
  process.env.PRIVACY_APPROVED = "yes";
  assert.equal(intake(), "live");
  assert.deepEqual(blockers(), []);
  /* Every setting is needed: without any one of them the form stays closed and names it. */
  for (const name of [
    "DATABASE_URL",
    "DATABASE_CA",
    "DATA_ENV",
    "RATE_SECRET",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "PRIVACY_CONTROLLER",
    "PRIVACY_ADDRESS",
    "PRIVACY_EMAIL",
    "PRIVACY_APPROVED",
    "REVIEW_PATH",
    "INTAKE",
  ]) {
    const value = process.env[name];
    delete process.env[name];
    assert.equal(intake(), "closed", name);
    assert.deepEqual(blockers(), [name]);
    process.env[name] = value;
  }
  process.env.VERCEL_ENV = "preview";
  assert.equal(ready(), false);
  process.env.DATA_ENV = "preview";
  assert.equal(intake(), "closed");
  process.env.INTAKE = "test";
  assert.equal(intake(), "test");
  process.env.DATABASE_URL = "postgres://postgres@pooler.invalid/postgres";
  assert.equal(ready(), false);
});
test("the review room exists only at a valid, configured address", () => {
  process.env.REVIEW_PATH = "quiet-place-4711";
  assert.equal(isRoom("quiet-place-4711"), true);
  for (const other of ["", "admin", "quiet-place-471", "quiet-place-47110", "QUIET-PLACE-4711"])
    assert.equal(isRoom(other), false, other);
  /* Too short, or not a plain path segment: no room at all, not even at that address. */
  for (const bad of ["", "admin", "short", "with/slash-in-it", "UPPERCASE-ROOM", "-leading-dash-"]) {
    process.env.REVIEW_PATH = bad;
    assert.equal(isRoom(bad), false, bad);
  }
  delete process.env.REVIEW_PATH;
  assert.equal(isRoom("undefined"), false);
});
test("missing email settings are named", () => {
  assert.deepEqual(mailGaps(), ["RESEND_API_KEY", "MAIL_FROM", "NOTIFY_EMAIL"]);
  Object.assign(process.env, {
    RESEND_API_KEY: "re_x",
    MAIL_FROM: "Circles <hello@example.invalid>",
    NOTIFY_EMAIL: "founder@example.invalid",
  });
  assert.deepEqual(mailGaps(), []);
  process.env.MAIL_FROM = "hello@example.invalid";
  assert.deepEqual(mailGaps(), ["MAIL_FROM"]);
});
test("missing backup and monitoring settings are named", () => {
  const names = ["CRON_SECRET", "BACKUP_DATABASE_URL", "BACKUP_KEY", "BLOB_STORE_ID", "RESEND_WEBHOOK_SECRET"];
  assert.deepEqual(upkeepGaps(), names);
  Object.assign(process.env, {
    CRON_SECRET: "0123456789abcdef",
    BACKUP_DATABASE_URL: "postgres://circles_backup.project@pooler.invalid/postgres",
    BACKUP_KEY: "age1" + "q".repeat(58),
    BLOB_STORE_ID: "store_x",
    RESEND_WEBHOOK_SECRET: "whsec_x",
  });
  assert.deepEqual(upkeepGaps(), []);
  /* Mistakes that are easy to make: the website's own login, and the private key instead of the public. */
  process.env.BACKUP_DATABASE_URL = "postgres://circles_web.project@pooler.invalid/postgres";
  process.env.BACKUP_KEY = "AGE-SECRET-KEY-1" + "Q".repeat(58);
  assert.deepEqual(upkeepGaps(), ["BACKUP_DATABASE_URL", "BACKUP_KEY"]);
  /* And the address that works from a Mac but not from Vercel. */
  process.env.BACKUP_DATABASE_URL = "postgres://circles_backup@db.abcdefgh.supabase.co:5432/postgres";
  assert.ok(upkeepGaps().includes("BACKUP_DATABASE_URL"));
  /* A test folder never replaces the storage outside development. */
  delete process.env.BLOB_STORE_ID;
  process.env.BACKUP_TEST_DIR = "/tmp/x";
  assert.ok(upkeepGaps().includes("BLOB_STORE_ID"));
});
test("the launch timeframe can be set, and falls back when it isn't plain text", () => {
  delete process.env.LAUNCH_TIMEFRAME;
  assert.equal(launch(), "in early 2027");
  process.env.LAUNCH_TIMEFRAME = " on 1 March 2027 ";
  assert.equal(launch(), "on 1 March 2027");
  for (const bad of ["", "x", "<b>soon</b>", "at https://evil.example", "a\nb c d"]) {
    process.env.LAUNCH_TIMEFRAME = bad;
    assert.equal(launch(), "in early 2027", bad);
  }
});
