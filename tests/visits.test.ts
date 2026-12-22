import { test } from "node:test";
import assert from "node:assert/strict";
import { countable } from "../lib/visits";

test("only public pages are counted, without query or fragment", () => {
  const site = "https://joincircles.vip";
  assert.equal(countable(site + "/"), site + "/");
  assert.equal(countable(site + "/apply?ref=instagram&email=a%40b.c#contact"), site + "/apply");
  assert.equal(countable(site + "/privacy?x=1"), site + "/privacy");
  /* The review room, whatever its address, and everything else stays out. */
  for (const path of ["/review-3f9a2c", "/admin", "/app", "/app/join?code=K7MPQ4RXWT", "/app/today", "/api/applications", "/apply/", "/APPLY", "/privacy/x", "//evil.example/", ""])
    assert.equal(countable(site + path), path === "" ? site + "/" : null, path);
  assert.equal(countable("not a url"), null);
});
