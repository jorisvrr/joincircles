import { test } from "node:test";
import assert from "node:assert/strict";
import { intake, ready } from "../lib/server/config";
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
    PRIVACY_CONTROLLER: "Example",
    PRIVACY_ADDRESS: "Example City",
    PRIVACY_EMAIL: "privacy@example.invalid",
    DATABASE_URL: "postgres://circles_web.project@pooler.invalid/postgres",
  });
  assert.equal(intake(), "closed");
  process.env.PRIVACY_APPROVED = "yes";
  assert.equal(intake(), "live");
  process.env.VERCEL_ENV = "preview";
  assert.equal(ready(), false);
  process.env.DATA_ENV = "preview";
  assert.equal(intake(), "closed");
  process.env.INTAKE = "test";
  assert.equal(intake(), "test");
  process.env.DATABASE_URL = "postgres://postgres@pooler.invalid/postgres";
  assert.equal(ready(), false);
});
