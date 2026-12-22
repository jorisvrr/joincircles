import { test } from "node:test";
import assert from "node:assert/strict";
import { draft, splitName, type DraftAnswers } from "../lib/profile-draft";
import { fromLocal, toLocal } from "../lib/time";
import { checkLink, completeness, handleProblem, readLinks, safeNext, suggestHandle } from "../lib/platform";

const answers: DraftAnswers = {
  fullName: "River van der Example", role: "Creative or designer", industries: ["Art and culture", "Design"], projects: "A fabricated project",
  city: "Amsterdam", region: "North Holland", country: "Netherlands", countryCode: "NL", website: "http://example.com", linkedin: "", instagram: "@river.example",
};
test("a profile starts from the application, without what was private in it", () => {
  const d = draft(answers);
  assert.deepEqual([d.first_name, d.last_name], ["River", "van der Example"]);
  assert.deepEqual([d.city, d.country, d.country_code], ["Amsterdam", "Netherlands", "NL"]);
  assert.deepEqual(d.communities, ["creatives"]);
  assert.deepEqual(d.interests, ["Arts & culture", "Design"]);
  assert.deepEqual(d.links?.map((l) => l.kind), ["website", "instagram"]);
  assert.match(d.links![0].url, /^https:\/\/example\.com/);
  /* Motivation, contribution, phone and email aren't even parameters: nothing else comes through. */
  assert.deepEqual(Object.keys(d).sort(), ["city", "communities", "country", "country_code", "currently", "first_name", "headline", "industry", "interests", "last_name", "links", "region"]);
});
test("an older or odd application still gives a usable start", () => {
  const d = draft({ ...answers, countryCode: null, role: "Something else", industries: [], projects: "word ".repeat(200), website: "not a link", instagram: "" });
  assert.equal(d.country, undefined);
  assert.equal(d.city, undefined);
  assert.deepEqual(d.links, []);
  assert.ok(d.currently!.length <= 400 && d.currently!.endsWith("word…"));
  assert.deepEqual(splitName("  Prince "), { first_name: "Prince", last_name: "" });
});
test("times are Amsterdam times, also around a clock change", () => {
  for (const [local, utc] of [
    ["2027-01-15T19:30", "2027-01-15T18:30:00.000Z"],
    ["2027-07-15T19:30", "2027-07-15T17:30:00.000Z"],
    ["2027-03-28T03:30", "2027-03-28T01:30:00.000Z"],
    ["2027-03-28T01:30", "2027-03-28T00:30:00.000Z"],
    ["2027-10-31T12:00", "2027-10-31T11:00:00.000Z"],
  ]) {
    assert.equal(fromLocal(local)?.toISOString(), utc);
    assert.equal(toLocal(utc), local);
  }
  for (const wrong of ["", "tomorrow", "2027-13-01T10:00", "2027-01-15 19:30"]) assert.equal(fromLocal(wrong), null);
});
test("links are https addresses of the right site, and an Instagram name will do", () => {
  const read = (values: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(values)) form.set("link_" + k, v);
    return readLinks(form);
  };
  assert.deepEqual(read({ instagram: "@river.example" }), { links: [{ kind: "instagram", url: "https://instagram.com/river.example" }] });
  assert.ok("links" in read({ instagram: "instagram.com/river" }));
  const refused: Record<string, string>[] = [
    { instagram: "https://elsewhere.example/river" }, { linkedin: "https://linkedin.com.elsewhere.example/in/x" }, { website: "javascript:alert(1)" },
  ];
  for (const wrong of refused) assert.ok("error" in read(wrong), JSON.stringify(wrong));
  assert.ok(checkLink("website", "https://user:pass@example.com").error);
  assert.deepEqual(read({}), { links: [] });
});
test("usernames", () => {
  assert.equal(suggestHandle("Zoë van der Bérg"), "zoe.vanderberg");
  assert.equal(handleProblem("@zoe.vanderberg"), null);
  for (const wrong of ["", ".a", "a.", "a..b", "a b", "a".repeat(31), "ünal"]) assert.ok(handleProblem(wrong), wrong);
});
test("after signing in only addresses inside Circles are followed", () => {
  assert.equal(safeNext("/app/messages/1"), "/app/messages/1");
  for (const wrong of ["https://elsewhere.example", "//elsewhere.example", "/\\elsewhere.example", "/app/../../x", "/apply", null, ["/app/x"]])
    assert.ok(!/elsewhere|\.\.|apply/.test(safeNext(wrong)), String(wrong));
});
test("a profile is complete when it says enough", () => {
  const empty = { avatar_path: null, bio: "", currently: "", industry: "", interests: [], communities: [], looking_for: "", specialties: [], links: [] };
  const full = { avatar_path: "a", bio: "a", currently: "a", industry: "a", interests: ["a"], communities: ["a"], looking_for: "a", specialties: ["a"], links: [{}] };
  const [none, all] = [completeness(empty as never), completeness(full as never)];
  assert.ok(none.percent < all.percent && all.percent === 100 && none.next);
});
