import { test } from "node:test";
import assert from "node:assert/strict";
import { latest } from "../lib/server/upkeep";
import { reason } from "../lib/server/reason";
import { diagnose, inspect, type Vitals } from "../lib/problems";

test("daily and weekly work is due from the right moment", () => {
  const at = (now: string, hour: number, weekday?: number) => latest(hour, weekday, new Date(now)).toISOString();
  assert.equal(at("2027-01-01T01:59:00Z", 2), "2026-12-31T02:00:00.000Z");
  assert.equal(at("2027-01-01T02:00:00Z", 2), "2027-01-01T02:00:00.000Z");
  /* 21 December 2026 is a Monday. */
  assert.equal(at("2026-12-21T06:59:00Z", 7, 1), "2026-12-14T07:00:00.000Z");
  assert.equal(at("2026-12-21T07:01:00Z", 7, 1), "2026-12-21T07:00:00.000Z");
  assert.equal(at("2026-12-27T23:00:00Z", 7, 1), "2026-12-21T07:00:00.000Z");
});
test("problems are judged from the totals", () => {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const fine: Vitals = {
    tasks: { check: { done: ago(0.2), attempts: 0 }, backup: { done: ago(20), attempts: 0 } },
    received: 1, waiting: 1, expiring: 0, overdue: 0, unsent: 0, undelivered: 0, emailed: 2, rejected: 4, turnedAway: {},
  };
  assert.deepEqual(inspect(fine), []);
  assert.deepEqual(diagnose({ ...fine, rejected: 5, unsent: 1, overdue: 1 }), ["rejected", "emails", "retention"]);
  const platform = { members: 3, joined: 0, reports: 0, feedback: 2, errors: 9, refused: 50, unsent: 2 };
  assert.deepEqual(diagnose({ ...fine, platform }), []);
  assert.deepEqual(diagnose({ ...fine, platform: { ...platform, reports: 1, errors: 10, refused: 51, unsent: 3 } }), ["reports", "memberEmails", "attempts", "errors"]);
  const backup = (done: string | null, attempts: number) => diagnose({ ...fine, tasks: { backup: { done, attempts } } });
  assert.deepEqual(backup(ago(40), 1), []);
  assert.deepEqual(backup(ago(40), 2), ["backup"]);
  assert.deepEqual(backup(null, 1), []);
  assert.deepEqual(backup(null, 2), ["backup"]);
  /* Copying photos goes on across runs, so a few unfinished ones are normal. */
  const photos = (done: string | null, attempts: number) => diagnose({ ...fine, tasks: { photos: { done, attempts } } });
  assert.deepEqual(photos(ago(30), 6), []);
  assert.deepEqual(photos(null, 3), []);
  assert.deepEqual(photos(ago(40), 4), ["photos"]);
  assert.deepEqual(inspect({ ...fine, undelivered: 1, tasks: { ...fine.tasks, check: { done: ago(2), attempts: 0 } } }), ["checks", "undelivered"]);
});
test("a failure is logged by its code, never with what it was about", () => {
  const coded = (message: string, code: string) => Object.assign(new Error(message), { code });
  assert.equal(reason(coded("Failing row contains (river@example.invalid)", "23514")), "23514");
  assert.equal(reason(coded('password authentication failed for user "x"', "28P01")), "28P01");
  assert.equal(reason(new TypeError("fetch failed", { cause: coded("connect 10.0.0.1", "ECONNREFUSED") })), "ECONNREFUSED");
  assert.equal(reason(new Error("Vercel Blob: Access denied, please provide a valid token for this resource.")), "Vercel Blob: Access denied, please provide a valid token for this resource.");
  assert.equal(reason(new Error("backup.mismatch")), "backup.mismatch");
  assert.equal(reason(new Error("river@example.invalid")), "unknown");
  assert.equal(reason(new TypeError("Cannot read River Example")), "TypeError");
  assert.equal(reason(coded("x", "river example")), "unknown");
  assert.equal(reason("River"), "unknown");
});
