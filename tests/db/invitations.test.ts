// Invitation links: who may make them, what opening one does (nothing), and how one is accepted:
// by the right address, with a code that counts wrong tries, exactly once, for a member's rights only.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import postgres from "postgres";
import { as, asStaff, ids, rejects, scenario, sql, type Tx } from "./harness";

after(() => sql.end());

const hash = (n: number) => n.toString(16).padStart(64, "0");
const founder = (tx: Tx) => tx`insert into admin.staff (user_id, role) values (${ids.founder}, 'founder')`;
const staff = <T,>(tx: Tx, fn: () => Promise<T>) => asStaff(tx, ids.founder, fn);
/** The server's own calls, before anyone is signed in. */
const server = <T,>(tx: Tx, fn: () => Promise<T>) => asStaff(tx, null, fn);

async function application(tx: Tx, email: string, status = "Approved") {
  const [app] = await tx`insert into intake.applications (request_id, fingerprint, "fullName", email, whatsapp, city, country, role,
    industries, projects, website, "workNote", instagram, linkedin, social, travel, source, referral, motivation, benefits,
    contribution, comments, form_version, notice_version)
    values (gen_random_uuid(), repeat('a', 64), 'Fern Example', ${email}, '', 'Utrecht', 'Netherlands',
    'Artist', '{Design}', 'Fabricated', '', '', '', '', '', 'Occasionally', 'Instagram', '', 'Private motivation', '{Private gatherings}',
    'Fabricated', '', 1, '2026-12-17') returning id`;
  if (status !== "Received") await tx`update intake.applications set status = ${status} where id = ${app.id}`;
  return app.id as string;
}
async function user(tx: Tx, email: string) {
  const id = uuid();
  await tx`insert into auth.users (id, email, aud, role) values (${id}, ${email}, 'authenticated', 'authenticated')`;
  return id;
}
const make = (tx: Tx, h: string, o: { app?: string; name?: string; email?: string; how?: string; days?: number; group?: string } = {}) =>
  staff(tx, () => tx`select admin.make_invitation(${h}, ${o.app ?? null}, ${o.name ?? ""}, ${o.email ?? null}, ${o.group ?? ""},
    ${o.how ?? "link"}, ${o.days ?? null}, ${tx.json(o.name ? { first_name: o.name.split(" ")[0] } : {})}) as m`).then((r) => r[0].m);
const view = (tx: Tx, h: string) => server(tx, () => tx`select admin.invitation_view(${h}) as v`).then((r) => r[0].v);
const code = (tx: Tx, h: string, email: string, proof: string) =>
  server(tx, () => tx`select admin.invitation_code(${h}, ${email}, ${proof}) as r`).then((r) => r[0].r);
const verify = (tx: Tx, h: string, email: string, proof: string) =>
  server(tx, () => tx`select admin.invitation_verify(${h}, ${email}, ${proof}) as v`).then((r) => r[0].v);
const redeem = (tx: Tx, h: string, email: string, proof: string, who: string) =>
  server(tx, () => tx`select admin.invitation_redeem(${h}, ${email}, ${proof}, ${who}, '2026-12-22') as m`).then((r) => r[0].m);

test("only staff make links; members and visitors reach none of it", () =>
  scenario(async (tx) => {
    await founder(tx);
    for (const who of [null, ids.alice])
      await rejects(asStaff(tx, who, () => tx`select admin.make_invitation(${hash(1)}, null, '', null, '', 'link', null, '{}')`), /Forbidden/);
    for (const fn of ["invitation_view", "invitations"])
      await rejects(as(tx, "alice", () => (fn === "invitations" ? tx`select admin.invitations()` : tx`select admin.invitation_view(${hash(1)})`)), /permission denied/);
    await rejects(as(tx, null, () => tx`select admin.invitation_code(${hash(1)}, 'x@example.test', ${hash(2)})`), /permission denied/);
    await rejects(as(tx, "alice", () => tx`select * from admin.invitations`), /permission denied/);
    await rejects(as(tx, "alice", () => tx`select * from admin.invitation_claims`), /permission denied/);
  }));

test("making a link: approved applicants and new people, never twice, never a member or the team", () =>
  scenario(async (tx) => {
    await founder(tx);
    await rejects(make(tx, hash(1), { app: await application(tx, "early@example.test", "Received") }), /Approve the application first/);
    const app = await application(tx, "fern@example.test");
    const made = await make(tx, hash(2), { app, how: "email", group: "First ten" });
    assert.equal(made.email, "fern@example.test", "the application's address");
    assert.equal(made.name, "Fern Example");
    await rejects(make(tx, hash(3), { app }), /already has an open invitation/);
    await rejects(make(tx, hash(3), { email: "fern@example.test" }), /already has an open invitation/);
    await rejects(make(tx, hash(3), { email: "alice@example.test" }), /already a member/);
    await rejects(make(tx, hash(3), { email: "carol@example.test" }), /already has an invitation/);
    await rejects(make(tx, hash(3), { email: "founder@example.test" }), /on the team/);
    await rejects(make(tx, hash(3), { how: "email" }), /Add the email address/);
    await rejects(make(tx, hash(3), { days: 0 }), /between 1 and 30/);
    await rejects(make(tx, hash(3), { days: 31 }), /between 1 and 30/);
    const open = await make(tx, hash(4), { days: 3 });
    assert.equal(open.email, null, "a link for whoever confirms an address first");
    const days = (new Date(open.expires_at).getTime() - Date.now()) / 86_400_000;
    assert.ok(days > 2.99 && days <= 3, "for as long as asked");
    // The list never carries a token's hash.
    const [list] = await staff(tx, () => tx`select admin.invitations() as l`);
    assert.equal(list.l.links.length, 2);
    assert.ok(!JSON.stringify(list.l).includes(hash(2)));
    assert.deepEqual(list.l.approved, [], "an approved applicant with an open link isn't offered again");
    const log = await tx`select action, actor from admin.actions where action like 'invitation.%'`;
    assert.deepEqual(log.map((r) => [r.action, r.actor]), [["invitation.created", ids.founder], ["invitation.created", ids.founder]]);
  }));

test("opening a link changes nothing", () =>
  scenario(async (tx) => {
    await founder(tx);
    await make(tx, hash(1), { name: "Gil Example" });
    const before = await tx`select to_jsonb(i) as row from admin.invitations i`;
    for (let i = 0; i < 3; i++) assert.equal((await view(tx, hash(1))).state, "pending");
    assert.deepEqual(await tx`select to_jsonb(i) as row from admin.invitations i`, before);
    assert.equal((await tx`select count(*)::int as n from admin.invitation_claims`)[0].n, 0);
    assert.equal((await view(tx, hash(1))).first_name, "Gil");
    assert.equal(await view(tx, hash(99)), null, "an unknown link is simply unknown");
  }));

test("accepting: only the invited address, a code that counts wrong tries, exactly once, as a plain member", () =>
  scenario(async (tx) => {
    await founder(tx);
    const app = await application(tx, "fern@example.test");
    const draft = { first_name: "Fern", last_name: "Example", city: "Utrecht", country: "Netherlands", country_code: "NL" };
    await staff(tx, () => tx`select admin.make_invitation(${hash(1)}, ${app}, '', null, 'First ten', 'email', 7, ${tx.json(draft)})`);
    assert.equal(await code(tx, hash(1), "someone@example.test", hash(10)), "mismatch");
    assert.equal(await code(tx, hash(1), " FERN@example.test ", hash(10)), "ok");
    for (let i = 0; i < 4; i++) assert.equal((await verify(tx, hash(1), "fern@example.test", hash(11))).state, "wrong");
    assert.equal((await verify(tx, hash(1), "fern@example.test", hash(11))).state, "locked");
    assert.equal((await verify(tx, hash(1), "fern@example.test", hash(10))).state, "locked", "even the right code, after five wrong");
    assert.equal(await code(tx, hash(1), "fern@example.test", hash(12)), "ok");
    assert.equal((await verify(tx, hash(1), "fern@example.test", hash(10))).state, "wrong", "only the newest code works");
    await tx`update admin.invitation_claims set expires_at = now() - interval '1 second'`;
    assert.equal((await verify(tx, hash(1), "fern@example.test", hash(12))).state, "stale");
    assert.equal(await code(tx, hash(1), "fern@example.test", hash(13)), "ok");
    assert.deepEqual(await verify(tx, hash(1), "fern@example.test", hash(13)), { state: "ok", user: null });

    const fern = await user(tx, "fern@example.test");
    const other = await user(tx, "other@example.test");
    await rejects(redeem(tx, hash(1), "fern@example.test", hash(13), other), /mismatch/);
    await rejects(redeem(tx, hash(1), "fern@example.test", hash(12), fern), /can't be redeemed/);
    assert.equal(await redeem(tx, hash(1), "fern@example.test", hash(13), fern), fern);

    const [m] = await tx`select status, designation, cohort, application_id, joined_at, notice_version from public.members where id = ${fern}`;
    assert.deepEqual({ ...m }, { status: "onboarding", designation: "member", cohort: "First ten", application_id: app, joined_at: null, notice_version: "2026-12-22" });
    const [p] = await tx`select first_name, city, country_code, handle from public.profiles where member_id = ${fern}`;
    assert.deepEqual({ ...p }, { first_name: "Fern", city: "Utrecht", country_code: "NL", handle: null });
    assert.equal((await tx`select count(*)::int as n from private.onboarding where member_id = ${fern} and step = 'started'`)[0].n, 1);
    // Nothing beyond a member's rights.
    assert.equal((await tx`select count(*)::int as n from admin.staff where user_id = ${fern}`)[0].n, 0);
    assert.equal((await tx`select count(*)::int as n from admin.verifications where member_id = ${fern}`)[0].n, 0);

    const [i] = await tx`select redeemed_by, redeemed_at is not null as used, draft from admin.invitations`;
    assert.deepEqual({ ...i }, { redeemed_by: fern, used: true, draft: {} }, "the draft is used up");
    assert.equal((await tx`select count(*)::int as n from admin.invitation_claims`)[0].n, 0);
    // Once.
    assert.equal((await view(tx, hash(1))).state, "redeemed");
    assert.equal(await code(tx, hash(1), "fern@example.test", hash(14)), "redeemed");
    assert.equal((await verify(tx, hash(1), "fern@example.test", hash(13))).state, "redeemed");
    await rejects(redeem(tx, hash(1), "fern@example.test", hash(13), fern), /can't be redeemed/);
    const [{ id }] = await tx`select id from admin.invitations`;
    await rejects(staff(tx, () => tx`select admin.revoke_invitation(${id})`), /no longer open/);
    await rejects(staff(tx, () => tx`select admin.renew_invitation(${id}, ${hash(2)}, null)`), /already been used/);
    const log = await tx`select action, actor from admin.actions where action = 'invitation.redeemed'`;
    assert.deepEqual(log.map((r) => r.actor), [fern]);
    // Erasing the member erases what the invitation said about them.
    await tx`delete from auth.users where id = ${fern}`;
    assert.equal((await tx`select count(*)::int as n from admin.invitations`)[0].n, 0);
  }));

test("an open link goes to the first address confirmed, and never to a member or the team", () =>
  scenario(async (tx) => {
    await founder(tx);
    await make(tx, hash(1));
    assert.equal(await code(tx, hash(1), "alice@example.test", hash(9)), "member");
    assert.equal(await code(tx, hash(1), "founder@example.test", hash(9)), "team");
    assert.equal(await code(tx, hash(1), "gil@example.test", hash(10)), "ok");
    assert.equal(await code(tx, hash(1), "hal@example.test", hash(20)), "ok");
    const gil = await user(tx, "gil@example.test");
    assert.equal((await verify(tx, hash(1), "gil@example.test", hash(10))).state, "ok");
    await redeem(tx, hash(1), "gil@example.test", hash(10), gil);
    assert.equal((await verify(tx, hash(1), "hal@example.test", hash(20))).state, "redeemed", "the second is too late");
    // Five codes a day for one address, ten addresses a day for one link.
    await make(tx, hash(2));
    for (let i = 0; i < 5; i++) assert.equal(await code(tx, hash(2), "ian@example.test", hash(30 + i)), "ok");
    assert.equal(await code(tx, hash(2), "ian@example.test", hash(40)), "busy");
    for (let i = 0; i < 9; i++) assert.equal(await code(tx, hash(2), `p${i}@example.test`, hash(50 + i)), "ok");
    assert.equal(await code(tx, hash(2), "late@example.test", hash(60)), "busy");
  }));

test("withdrawn, expired, replaced and paused links stop working", () =>
  scenario(async (tx) => {
    await founder(tx);
    const made = await make(tx, hash(1), { email: "jo@example.test" });
    assert.equal(await code(tx, hash(1), "jo@example.test", hash(10)), "ok");
    await staff(tx, () => tx`select admin.revoke_invitation(${made.id})`);
    assert.equal((await view(tx, hash(1))).state, "revoked");
    assert.equal(await code(tx, hash(1), "jo@example.test", hash(11)), "revoked");
    assert.equal((await tx`select count(*)::int as n from admin.invitation_claims`)[0].n, 0, "its codes go with it");
    await rejects(staff(tx, () => tx`select admin.revoke_invitation(${made.id})`), /no longer open/);
    // A new link opens it again, and only the new link works.
    await staff(tx, () => tx`select admin.renew_invitation(${made.id}, ${hash(2)}, 1)`);
    assert.equal(await view(tx, hash(1)), null);
    assert.equal((await view(tx, hash(2))).state, "pending");
    await tx`update admin.invitations set expires_at = now() - interval '1 second'`;
    assert.equal((await view(tx, hash(2))).state, "expired");
    assert.equal(await code(tx, hash(2), "jo@example.test", hash(12)), "expired");
    // Once it has run out, the person can be invited afresh; the old one is closed.
    await make(tx, hash(3), { email: "jo@example.test" });
    assert.equal((await view(tx, hash(2))).state, "revoked");
    await staff(tx, () => tx`select admin.change_setting('invitations', 'false')`);
    assert.equal((await view(tx, hash(3))).state, "closed");
    assert.equal(await code(tx, hash(3), "jo@example.test", hash(13)), "closed");
    const log = await tx`select action from admin.actions where action like 'invitation.%' order by created_at, action`;
    assert.deepEqual(log.map((r) => r.action).sort(), ["invitation.created", "invitation.created", "invitation.renewed", "invitation.revoked"]);
  }));

test("closed invitations and old codes are deleted in time", () =>
  scenario(async (tx) => {
    await founder(tx);
    const old = await make(tx, hash(1));
    const recent = await make(tx, hash(2));
    await code(tx, hash(2), "kim@example.test", hash(10));
    await tx`update admin.invitations set expires_at = now() - interval '91 days' where id = ${old.id}`;
    await tx`update admin.invitation_claims set expires_at = now() - interval '2 days'`;
    await server(tx, () => tx`select admin.expire()`);
    assert.deepEqual((await tx`select id from admin.invitations`).map((r) => r.id), [recent.id]);
    assert.equal((await tx`select count(*)::int as n from admin.invitation_claims`)[0].n, 0);
  }));

/* Two people with the same open link, at the same moment, on two connections: one gets in. */
test("two redemptions at once: the second waits, then finds it used", async () => {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  const a = postgres(url, { max: 1, onnotice: () => {} });
  const b = postgres(url, { max: 1, onnotice: () => {} });
  const h = hash(0xc0ffee);
  const people = { lee: uuid(), max: uuid() };
  try {
    await sql`insert into admin.invitations (token_hash, delivery, created_by, expires_at) values (${h}, 'link', ${ids.founder}, now() + interval '1 day')`;
    await sql`insert into auth.users (id, email, aud, role) values (${people.lee}, 'lee-race@example.test', 'authenticated', 'authenticated'),
      (${people.max}, 'max-race@example.test', 'authenticated', 'authenticated')`;
    assert.equal((await sql`select admin.invitation_code(${h}, 'lee-race@example.test', ${hash(1)}) as r`)[0].r, "ok");
    assert.equal((await sql`select admin.invitation_code(${h}, 'max-race@example.test', ${hash(2)}) as r`)[0].r, "ok");
    let second: Promise<{ state: string }> | undefined;
    await a.begin(async (tx) => {
      assert.equal((await tx`select admin.invitation_verify(${h}, 'lee-race@example.test', ${hash(1)}) as v`)[0].v.state, "ok");
      second = b.begin(async (other) => (await other`select admin.invitation_verify(${h}, 'max-race@example.test', ${hash(2)}) as v`)[0].v);
      await new Promise((done) => setTimeout(done, 300));
      await tx`select admin.invitation_redeem(${h}, 'lee-race@example.test', ${hash(1)}, ${people.lee})`;
    });
    assert.equal((await second!).state, "redeemed");
    assert.equal((await sql`select count(*)::int as n from public.members where id in (${people.lee}, ${people.max})`)[0].n, 1);
  } finally {
    await sql`delete from auth.users where id in (${people.lee}, ${people.max})`;
    await sql`delete from admin.invitations where token_hash = ${h}`;
    await sql`delete from admin.actions where action = 'invitation.redeemed' and actor = ${people.lee}`;
    await a.end();
    await b.end();
  }
});
