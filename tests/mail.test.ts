import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmation, greetingName, notification } from "../lib/server/mail";
const person = {
  fullName: "Rowan Example",
  email: "rowan@example.invalid",
  role: "Founder",
  city: "Delft",
  country: "Netherlands",
};
test("a stranger's address never receives text an applicant chose", () => {
  assert.equal(greetingName("  Zoë van Dam "), "Zoë");
  assert.equal(greetingName("Jean-Luc O’Neill"), "Jean-Luc");
  for (const name of ["http://evil.example", "evil.example", "Win€1000", "<b>x</b>", "a".repeat(25), "", "@home"])
    assert.equal(greetingName(name), "", name);
  const sent = confirmation({ ...person, fullName: "visit.evil.example now", city: "PAYLOAD", country: "PAYLOAD" });
  assert.match(sent.text, /^Thank you\.\n/);
  assert.doesNotMatch(sent.html + sent.text, /evil|PAYLOAD/);
});
test("the alert escapes what applicants typed and keeps subjects fixed", () => {
  const sent = notification({ ...person, fullName: '<img src=x onerror="1">', city: "A & B" });
  assert.doesNotMatch(sent.html, /<img src=x|A & B/);
  assert.match(sent.html, /&#60;img src=x/);
  assert.equal(sent.subject, "New Circles application");
  assert.doesNotMatch(sent.html + sent.text, /rowan@example/);
});
