// Verification and the Affiliate role: who may grant them, who may see them, and what they never give.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { as, asStaff, ids, rejects, scenario, sql, type Tx } from "./harness";

after(() => sql.end());

const staff = (tx: Tx) =>
  tx`insert into admin.staff (user_id, role) values (${ids.founder}, 'founder'), (${ids.erin}, 'admin')`;
const verified = async (tx: Tx, viewer: "alice" | "bob", whom: keyof typeof ids) =>
  (await as(tx, viewer, () => tx`select verified from public.people where id = ${ids[whom]}`))[0]?.verified;

test("members can't see or write verification and roles directly", () =>
  scenario(async (tx) => {
    for (const table of ["admin.verifications", "admin.designations"])
      await rejects(as(tx, "alice", () => tx`select * from ${tx(table)}`.then(() => {})), /permission denied/);
    await rejects(
      as(tx, "alice", () => tx`insert into admin.verifications (member_id, verified_by) values (${ids.alice}, ${ids.alice})`),
      /permission denied/,
    );
    // Their own members row is read-only, so a member can't make themselves an Affiliate or the founder.
    await rejects(as(tx, "alice", () => tx`update public.members set designation = 'affiliate' where id = ${ids.alice}`), /permission denied/);
    await rejects(as(tx, "alice", () => tx`select admin.set_verified(${ids.alice}, true, '')`), /permission denied/);
    await rejects(as(tx, "alice", () => tx`select admin.set_designation(${ids.alice}, 'affiliate', '')`), /permission denied/);
    const [m] = await tx`select designation from public.members where id = ${ids.alice}`;
    assert.equal(m.designation, "member");
  }));

test("only the founder grants verification and the Affiliate role, never another admin", () =>
  scenario(async (tx) => {
    await staff(tx);
    await rejects(asStaff(tx, null, () => tx`select admin.set_verified(${ids.alice}, true, '')`), /Forbidden/);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.set_verified(${ids.alice}, true, '')`), /Forbidden/);
    await rejects(asStaff(tx, ids.erin, () => tx`select admin.set_verified(${ids.alice}, true, '')`), /Forbidden/);
    await rejects(asStaff(tx, ids.erin, () => tx`select admin.set_designation(${ids.alice}, 'affiliate', '')`), /Forbidden/);
    await rejects(asStaff(tx, ids.erin, () => tx`select admin.set_designation(${ids.erin}, 'affiliate', '')`), /Forbidden/);
    assert.equal(await verified(tx, "bob", "alice"), false);
  }));

test("the founder verifies a member: everyone sees it at once, and it is recorded", () =>
  scenario(async (tx) => {
    await staff(tx);
    await asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.alice}, true, 'Known in person')`);
    assert.equal(await verified(tx, "bob", "alice"), true);
    assert.equal(await verified(tx, "alice", "alice"), true);
    // Verification says nothing about the role.
    const [m] = await tx`select designation from public.members where id = ${ids.alice}`;
    assert.equal(m.designation, "member");
    // Granting twice changes nothing and writes no second record.
    await asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.alice}, true, '')`);
    await asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.alice}, false, 'Withdrawn')`);
    assert.equal(await verified(tx, "bob", "alice"), false);
    const log = await tx`select action, actor, note from admin.actions where target_member = ${ids.alice} order by created_at, action`;
    assert.deepEqual(
      log.map((r) => [r.action, r.actor, r.note]).sort(),
      [
        ["member.unverified", ids.founder, "Withdrawn"],
        ["member.verified", ids.founder, "Known in person"],
      ],
    );
    const [one] = await asStaff(tx, ids.founder, () => tx`select admin.member(${ids.alice}) as m`);
    assert.equal(one.m.marks.verified, null);
  }));

test("the founder stays verified and keeps the Founder role; nobody changes their own", () =>
  scenario(async (tx) => {
    await staff(tx);
    await asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.founder}, true, '')`);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.founder}, false, '')`), /stays verified/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.founder}, 'member', '')`), /own role/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.alice}, 'founder', '')`), /Unknown role/);
    // Someone who isn't a current member can't be verified or given a role.
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.carol}, true, '')`), /current member/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.carol}, 'affiliate', '')`), /current member/);
    const [f] = await tx`select designation from public.members where id = ${ids.founder}`;
    assert.equal(f.designation, "founder");
    assert.equal(await verified(tx, "bob", "founder"), true);
  }));

test("an Affiliate keeps ordinary permissions and a section only they can write", () =>
  scenario(async (tx) => {
    await staff(tx);
    // Not an Affiliate yet: no section.
    await rejects(as(tx, "alice", () => tx`insert into public.affiliate_profiles (organisation) values ('Fabricated Studio')`), /row-level security/);
    await asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.alice}, 'affiliate', 'Official partner')`);
    const [d] = await tx`select designation, set_by, note from admin.designations where member_id = ${ids.alice}`;
    assert.deepEqual([d.designation, d.set_by, d.note], ["affiliate", ids.founder, "Official partner"]);
    await as(tx, "alice", () => tx`insert into public.affiliate_profiles (organisation, expertise, website) values ('Fabricated Studio', ${["Hotels"]}, 'https://example.test')`);
    const seen = await as(tx, "bob", () => tx`select organisation from public.affiliate_profiles where member_id = ${ids.alice}`);
    assert.deepEqual(seen.map((r) => r.organisation), ["Fabricated Studio"]);
    // Bob can't write Alice's section, nor give himself one.
    const changed = await as(tx, "bob", () => tx`update public.affiliate_profiles set organisation = 'Taken' where member_id = ${ids.alice} returning 1`);
    assert.equal(changed.length, 0);
    await rejects(as(tx, "bob", () => tx`insert into public.affiliate_profiles (organisation) values ('Bob Ltd')`), /row-level security/);
    await rejects(as(tx, "alice", () => tx`insert into public.affiliate_profiles (member_id, organisation) values (${ids.bob}, 'For Bob')`), /permission denied|row-level security/);
    await rejects(as(tx, "alice", () => tx`update public.affiliate_profiles set website = 'http://plain.test' where member_id = ${ids.alice}`), /check constraint/);
    // The role is no staff access.
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.overview()`), /Forbidden/);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.set_verified(${ids.bob}, true, '')`), /Forbidden/);
    // Back to Member: the section is kept but no longer shown, and can't be edited.
    await asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.alice}, 'member', '')`);
    assert.equal((await as(tx, "bob", () => tx`select 1 from public.affiliate_profiles where member_id = ${ids.alice}`)).length, 0);
    await rejects(as(tx, "alice", () => tx`update public.affiliate_profiles set organisation = 'Still here' where member_id = ${ids.alice}`), /row-level security/);
    const log = await tx`select action from admin.actions where target_member = ${ids.alice} order by created_at`;
    assert.deepEqual(log.map((r) => r.action).sort(), ["member.affiliate", "member.member"]);
  }));

test("the review list filters by role and verification", () =>
  scenario(async (tx) => {
    await staff(tx);
    await asStaff(tx, ids.founder, () => tx`select admin.set_designation(${ids.bob}, 'affiliate', '')`);
    await asStaff(tx, ids.founder, () => tx`select admin.set_verified(${ids.bob}, true, '')`);
    const affiliates = await asStaff(tx, ids.erin, () => tx`select id, verified from admin.members('', '', 0, 'affiliate', '')`);
    assert.deepEqual(affiliates.map((r) => [r.id, r.verified]), [[ids.bob, true]]);
    const unverified = await asStaff(tx, ids.erin, () => tx`select id from admin.members('', 'active', 0, '', 'no')`);
    assert.ok(!unverified.some((r) => r.id === ids.bob));
    assert.ok(unverified.some((r) => r.id === ids.alice));
  }));

test("no table or view gives anon anything, or members more than reading and writing", () =>
  scenario(async (tx) => {
    // Truncate, trigger, references and maintain ignore row-level security or reach past it; only the
    // platform's own roles may hold them. Anon holds nothing in these schemas at all.
    const loose = await tx`
      select n.nspname || '.' || c.relname || ': ' || r.rolname || ' ' || a.privilege_type as grant
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) a
      join pg_roles r on r.oid = a.grantee
      where n.nspname in ('public', 'admin', 'private', 'intake') and c.relkind in ('r', 'v', 'm', 'p')
        and (r.rolname = 'anon' or (r.rolname = 'authenticated' and a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')))
      order by 1`;
    assert.deepEqual(loose.map((r) => r.grant), []);
  }));
