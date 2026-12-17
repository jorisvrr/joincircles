import test from "node:test";
import assert from "node:assert/strict";
import { submission } from "../lib/application";
import { csvCell } from "../lib/review";
import { example } from "./example";
test("normalizes email and international WhatsApp", () => {
  const data = example();
  data.answers.email = " River@example.invalid ";
  data.answers.whatsapp = "+31 6 1234 5678";
  const result = submission.parse(data);
  assert.equal(result.answers.whatsapp, "+31612345678");
  assert.equal(result.answers.email, "river@example.invalid");
});
test("rejects untrusted input and conflicting choices", () => {
  const data = example();
  for (const patch of [
    { website: "javascript:alert(1)" },
    { social: "https://user:pass@site.test" },
    { fullName: " " },
    { comments: "a".repeat(1201) },
    { industries: ["Design", "Design"] },
    { source: "Instagram" },
    { role: "CEO" },
    { whatsapp: "12345" },
    { status: "Approved" },
    { email: "bad@" },
    { projects: "\0" },
  ]) {
    assert.equal(
      submission.safeParse({ ...data, answers: { ...data.answers, ...patch } })
        .success,
      false,
    );
  }
  for (const patch of [
    { companyFax: "bot" },
    { noticeVersion: "old" },
    { acknowledged: false },
    { requestId: "foo" },
    { marketing: "yes" },
  ])
    assert.equal(submission.safeParse({ ...data, ...patch }).success, false);
});
test("spreadsheet-safe cells", () => {
  for (const v of ["=test", "  @sum", "－5", "+5", "\n-3"])
    assert.ok(csvCell(v).startsWith('"\t'));
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
