import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptance, confirmation, greetingName, notification } from "../lib/server/mail";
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
test("the acceptance email greets by first name only when it is plainly a name", () => {
  process.env.LAUNCH_TIMEFRAME = "in spring 2027";
  const sent = acceptance(person);
  assert.equal(sent.subject, "Welcome to Circles.");
  assert.equal(sent.to, person.email);
  assert.match(sent.text, /^Hi Rowan,\n/);
  assert.match(sent.text, /access to the private network in spring 2027, along with/);
  assert.match(sent.html, /Hi Rowan,/);
  const odd = acceptance({ ...person, fullName: "<b>evil.example</b>", city: "PAYLOAD" });
  assert.match(odd.text, /^Hi,\n/);
  assert.doesNotMatch(odd.html + odd.text, /evil|PAYLOAD/);
});
