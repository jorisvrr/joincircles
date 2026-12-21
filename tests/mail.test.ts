import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { acceptance, confirmation, greetingName, moment, notification } from "../lib/emails/letters";
import { samples } from "../lib/emails/samples";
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
  const sent = confirmation({ ...person, fullName: "visit.evil.example now", city: "PAYLOAD", country: "PAYLOAD" } as typeof person);
  assert.match(sent.text, /^Thank you\.\n/);
  assert.doesNotMatch(sent.html + sent.text, /evil|PAYLOAD/);
});
test("the founder's note escapes what applicants typed and keeps subjects fixed", () => {
  const sent = notification({ ...person, fullName: '<img src=x onerror="1">', city: "A & B" });
  assert.doesNotMatch(sent.html, /<img src=x|A & B/);
  assert.match(sent.html, /&#60;img src=x/);
  assert.equal(sent.subject, "New Circles application");
  assert.doesNotMatch(sent.html + sent.text, /rowan@example/);
});
test("the acceptance says when access opens and has nothing to press", () => {
  const sent = acceptance(person, "in spring 2027", { contact: "hello@joincircles.vip" });
  assert.equal(sent.subject, "Welcome to Circles.");
  assert.match(sent.text, /^You’re in\.\n\nHi Rowan,\n/);
  assert.match(sent.text, /Your access opens: Spring 2027/);
  assert.match(sent.html, />Spring 2027</);
  assert.doesNotMatch(sent.html, /class="act"/);
  const links = [...sent.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(links)].sort(), ["https://joincircles.vip", "https://www.instagram.com/circles.private/", "mailto:hello@joincircles.vip"]);
  const odd = acceptance({ ...person, fullName: "<b>evil.example</b>" }, "in early 2027");
  assert.match(odd.text, /\n\nHi,\n/);
  assert.doesNotMatch(odd.html + odd.text, /evil/);
  for (const [said, shown] of [["in early 2027", "Early 2027"], ["on 1 March 2027", "1 March 2027"], ["this spring", "This spring"]])
    assert.equal(moment(said), shown);
});
test("every email follows the same rules", () => {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  for (const [name, { html, text, subject }] of Object.entries(samples())) {
    /* Gmail cuts off longer emails, and drops a longer style block altogether. */
    assert.ok(Buffer.byteLength(html) < 60_000, name);
    assert.ok(html.match(/<style>\n([^]*?)<\/style>/)![1].length < 8000, name);
    assert.ok(subject.length < 50, name);
    /* One picture, described, from our own site, with a still version for people who prefer less motion. */
    assert.equal(html.match(/<img /g)!.length, 1);
    assert.match(html, /<a href="https:\/\/joincircles\.vip"><picture>.*alt="Circles"/);
    for (const [, file] of html.matchAll(/https:\/\/joincircles\.vip(\/email\/[^"]+)/g)) assert.ok(existsSync("public" + file), file);
    /* Words are never only in the picture, and the plain text says the same. */
    const words = html.replace(/<(style|title|div)[^]*?<\/\1>|<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&\w+;/g, " ");
    for (const line of text.split("\n").flatMap((l) => l.split(/: | https:\S+/)).map((l) => l.trim()))
      if (line && line !== "--" && !line.startsWith("http")) assert.ok(words.replace(/\s+/g, " ").includes(line), `${name}: ${line}`);
    /* Text is readable on the paper in light mode, and with Apple Mail's dark colours. */
    for (const [, color] of html.matchAll(/[;"]color:(#[0-9a-f]{6})/g))
      if (!["#f6f5f3", "#ffffff"].includes(color)) assert.ok(contrast(color, "#f6f5f3") >= 4.5, `${name} ${color}`);
    for (const [, color] of html.matchAll(/\.(?:ink|soft|blue)\{color:(#[0-9a-f]{6})/g)) assert.ok(contrast(color, "#161618") >= 4.5, color);
  }
});
