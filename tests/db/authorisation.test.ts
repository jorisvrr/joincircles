import { after, test } from "node:test";
import assert from "node:assert/strict";
import { as, asStaff, ids, rejects, scenario, sql, type Tx } from "./harness";

after(() => sql.end());

const uuid = () => crypto.randomUUID();

test("anonymous visitors can read nothing", () =>
  scenario(async (tx) => {
    for (const table of [
      "people",
      "profiles",
      "posts",
      "messages",
      "gatherings",
      "members",
    ])
      await rejects(
        as(tx, null, () =>
          tx`select * from ${tx("public." + table)}`.then(() => {}),
        ),
        /permission denied/,
      );
    await rejects(
      as(tx, null, () => tx`select public.inbox()`),
      /permission denied/,
    );
  }));

test("an invited (not yet active) member sees nobody and can't post", () =>
  scenario(async (tx) => {
    const rows = await as(tx, "carol", () => tx`select id from public.people`);
    assert.equal(rows.length, 0);
    await rejects(
      as(
        tx,
        "carol",
        () => tx`insert into public.posts (body) values ('hello')`,
      ),
      /row-level security/,
    );
    const own = await as(
      tx,
      "carol",
      () => tx`select status from public.members`,
    );
    assert.deepEqual(
      own.map((r) => r.status),
      ["invited"],
    );
  }));

test("a suspended member reads nothing, even with a valid token", () =>
  scenario(async (tx) => {
    await as(
      tx,
      "alice",
      () => tx`insert into public.posts (body) values ('From Alice')`,
    );
    assert.equal(
      (await as(tx, "dave", () => tx`select id from public.people`)).length,
      0,
    );
    assert.equal(
      (await as(tx, "dave", () => tx`select id from public.posts`)).length,
      0,
    );
    await rejects(
      as(tx, "dave", () => tx`select public.request_connection(${ids.alice})`),
      /Not an active member/,
    );
    // And other members don't see the suspended member either.
    const seen = await as(
      tx,
      "alice",
      () => tx`select handle from public.people`,
    );
    assert.ok(!seen.some((r) => r.handle === "dave"));
  }));

test("the directory masks each section by relationship", () =>
  scenario(async (tx) => {
    const before = await as(
      tx,
      "alice",
      () =>
        tx`select currently, communities from public.people where id = ${ids.bob}`,
    );
    assert.equal(
      before[0].currently,
      null,
      "Currently defaults to connections only",
    );
    assert.deepEqual(
      before[0].communities,
      ["founders"],
      "Communities default to all members",
    );
    await as(
      tx,
      "alice",
      () => tx`select public.request_connection(${ids.bob}, 'Hello')`,
    );
    await as(
      tx,
      "bob",
      () => tx`select public.respond_connection(${ids.alice}, true)`,
    );
    const afterwards = await as(
      tx,
      "alice",
      () =>
        tx`select currently, relation from public.people where id = ${ids.bob}`,
    );
    assert.equal(afterwards[0].relation, "connection");
    assert.equal(afterwards[0].currently, "Working on Bob Example");
    // Hidden profiles disappear entirely.
    await as(
      tx,
      "erin",
      () =>
        tx`update public.profiles set visibility = 'only_me' where member_id = ${ids.erin}`,
    );
    assert.equal(
      (
        await as(
          tx,
          "alice",
          () => tx`select id from public.people where id = ${ids.erin}`,
        )
      ).length,
      0,
    );
    assert.equal(
      (
        await as(
          tx,
          "erin",
          () => tx`select id from public.people where id = ${ids.erin}`,
        )
      ).length,
      1,
    );
    // Search never matches a hidden section.
    await as(
      tx,
      "bob",
      () =>
        tx`update public.profiles set show_communities = 'only_me' where member_id = ${ids.bob}`,
    );
    await as(
      tx,
      "alice",
      () => tx`select public.remove_connection(${ids.bob})`,
    );
    const found = await as(
      tx,
      "alice",
      () =>
        tx`select id from public.people where communities @> '{founders}' and id <> ${ids.alice}`,
    );
    assert.equal(found.length, 0);
  }));

test("handles are unique in any case, and reserved names stay reserved", () =>
  scenario(async (tx) => {
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.profiles set handle = 'Bob.Example' where member_id = ${ids.alice}`,
      ),
      /duplicate key/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.profiles set handle = 'admin' where member_id = ${ids.alice}`,
      ),
      /reserved/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.profiles set handle = 'joris' where member_id = ${ids.founder}`,
      ).then(async () => {
        // A member can't touch someone else's row: the update affects nothing.
        const [row] =
          await tx`select handle from public.profiles where member_id = ${ids.founder}`;
        if (row.handle !== "joris") throw new Error("changed");
        throw new Error("no effect");
      }),
      /no effect/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.profiles set handle = 'a..b' where member_id = ${ids.alice}`,
      ),
      /check constraint/,
    );
    // @joris belongs to membership 000001: free for the founder to take back after a change.
    await as(
      tx,
      "founder",
      () =>
        tx`update public.profiles set handle = 'joris.vr' where member_id = ${ids.founder}`,
    );
    const [state] = await as(
      tx,
      "alice",
      () => tx`select public.handle_available('@JORIS') as s`,
    );
    assert.equal(state.s, "reserved");
    await as(
      tx,
      "founder",
      () =>
        tx`update public.profiles set handle = 'joris' where member_id = ${ids.founder}`,
    );
    const [taken] = await as(
      tx,
      "alice",
      () => tx`select public.handle_available('bob.example') as s`,
    );
    assert.equal(taken.s, "taken");
  }));

test("members can't change their status, number or someone else's profile", () =>
  scenario(async (tx) => {
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.members set status = 'active' where id = ${ids.alice}`,
      ),
      /permission denied/,
    );
    await rejects(
      as(tx, "carol", () => tx`update public.members set status = 'active'`),
      /permission denied/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () => tx`update public.profiles set member_id = ${ids.bob}`,
      ),
      /permission denied/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`insert into public.notifications (recipient, category, kind) values (${ids.bob}, 'replies', 'x.y')`,
      ),
      /permission denied/,
    );
  }));

test("blocking hides members from each other everywhere", () =>
  scenario(async (tx) => {
    await as(
      tx,
      "bob",
      () => tx`insert into public.posts (body) values ('From Bob')`,
    );
    await as(tx, "alice", () => tx`select public.block_member(${ids.bob})`);
    assert.equal(
      (
        await as(
          tx,
          "alice",
          () => tx`select id from public.people where id = ${ids.bob}`,
        )
      ).length,
      0,
    );
    assert.equal(
      (
        await as(
          tx,
          "bob",
          () => tx`select id from public.people where id = ${ids.alice}`,
        )
      ).length,
      0,
    );
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.posts`)).length,
      0,
    );
    await rejects(
      as(tx, "bob", () => tx`select public.request_connection(${ids.alice})`),
      /isn't available/,
    );
    // Bob isn't told: his own block list is empty.
    assert.equal(
      (await as(tx, "bob", () => tx`select * from public.blocks`)).length,
      0,
    );
  }));

test("posts follow their audience; reactions are private to the author", () =>
  scenario(async (tx) => {
    const [post] = await as(
      tx,
      "bob",
      () =>
        tx`insert into public.posts (body, audience) values ('Connections only', 'connections') returning id`,
    );
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.posts`)).length,
      0,
    );
    await as(
      tx,
      "alice",
      () => tx`select public.request_connection(${ids.bob})`,
    );
    await as(
      tx,
      "bob",
      () => tx`select public.respond_connection(${ids.alice}, true)`,
    );
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.posts`)).length,
      1,
    );
    await as(
      tx,
      "alice",
      () =>
        tx`insert into public.post_reactions (post_id, emoji) values (${post.id}, '👏')`,
    );
    await as(tx, "erin", () => tx`select 1`); // Erin isn't connected: she can't see the post or react.
    await rejects(
      as(
        tx,
        "erin",
        () =>
          tx`insert into public.post_reactions (post_id, emoji) values (${post.id}, '👏')`,
      ),
      /row-level security/,
    );
    assert.equal(
      (await as(tx, "bob", () => tx`select * from public.post_reactions`))
        .length,
      1,
    );
    // Mentions notify a member who can see the post.
    await as(
      tx,
      "bob",
      () =>
        tx`insert into public.posts (body) values ('Thanks @alice, and not hello@erin.example')`,
    );
    const notes = await as(
      tx,
      "alice",
      () =>
        tx`select kind from public.notifications where kind = 'post.mention'`,
    );
    assert.equal(notes.length, 1);
    assert.equal(
      (
        await as(
          tx,
          "erin",
          () =>
            tx`select kind from public.notifications where kind = 'post.mention'`,
        )
      ).length,
      0,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`update public.posts set body = 'hijack' where id = ${post.id} returning id`,
      ).then((r) => {
        if (r.length === 0) throw new Error("no effect");
      }),
      /no effect/,
    );
  }));

test("messages: requests stay hidden until accepted, and outsiders read nothing", () =>
  scenario(async (tx) => {
    await rejects(
      as(
        tx,
        "alice",
        () => tx`select public.start_conversation(${ids.bob}, 'Hi', ${uuid()})`,
      ),
      /Connect first/,
    );
    await as(
      tx,
      "bob",
      () =>
        tx`update public.member_settings set message_audience = 'requests' where member_id = ${ids.bob}`,
    );
    const client = uuid();
    const [{ cid }] = await as(
      tx,
      "alice",
      () =>
        tx`select public.start_conversation(${ids.bob}, 'Hello Bob', ${client}) as cid`,
    );
    assert.equal(
      (await as(tx, "bob", () => tx`select body from public.messages`)).length,
      0,
      "request text hidden",
    );
    const inbox = await as(tx, "bob", () => tx`select * from public.inbox()`);
    assert.equal(inbox[0].state, "request_in");
    assert.equal(inbox[0].last_body, null);
    await rejects(
      as(
        tx,
        "alice",
        () => tx`select public.send_message(${cid}, 'Second', ${uuid()})`,
      ),
      /waiting/,
    );
    // Retrying with the same client id returns the original instead of a duplicate.
    const again = await as(
      tx,
      "alice",
      () => tx`select (public.send_message(${cid}, 'Hello Bob', ${client})).id`,
    );
    assert.equal(again.length, 1);
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.messages`)).length,
      1,
    );
    await as(tx, "bob", () => tx`select public.respond_request(${cid}, true)`);
    assert.equal(
      (await as(tx, "bob", () => tx`select body from public.messages`))[0].body,
      "Hello Bob",
    );
    assert.equal(
      (await as(tx, "bob", () => tx`select public.unread_messages() as n`))[0]
        .n,
      1,
    );
    await as(tx, "bob", () => tx`select public.mark_read(${cid})`);
    assert.equal(
      (await as(tx, "bob", () => tx`select public.unread_messages() as n`))[0]
        .n,
      0,
    );
    // A third member, and staff, can't read it.
    assert.equal(
      (await as(tx, "erin", () => tx`select id from public.messages`)).length,
      0,
    );
    await rejects(
      asStaff(tx, ids.founder, () => tx`select body from public.messages`),
      /permission denied/,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`insert into public.messages (conversation_id, sender, body, client_id) values (${cid}, ${ids.alice}, 'x', ${uuid()})`,
      ),
      /permission denied/,
    );
    // Blocking closes it for both.
    await as(tx, "bob", () => tx`select public.block_member(${ids.alice})`);
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.messages`)).length,
      0,
    );
    await rejects(
      as(
        tx,
        "alice",
        () => tx`select public.send_message(${cid}, 'Still there?', ${uuid()})`,
      ),
      /can't write/,
    );
  }));

test("gatherings keep the place for confirmed guests and respect capacity", () =>
  scenario(async (tx) => {
    const [g] = await as(
      tx,
      "alice",
      () => tx`insert into public.gatherings (title, visibility, approval, capacity, starts_at, ends_at, area)
      values ('Dinner', 'members', 'direct', 1, now() + interval '2 days', now() + interval '2 days 3 hours', 'Jordaan, Amsterdam') returning id`,
    );
    await as(
      tx,
      "alice",
      () =>
        tx`update public.gathering_details set place = 'Fabricated Street 1' where gathering_id = ${g.id}`,
    );
    assert.equal(
      (
        await as(
          tx,
          "bob",
          () => tx`select place from public.gathering_details`,
        )
      ).length,
      0,
    );
    assert.equal(
      (
        await as(
          tx,
          "bob",
          () => tx`select public.join_gathering(${g.id}) as s`,
        )
      )[0].s,
      "attending",
    );
    assert.equal(
      (
        await as(
          tx,
          "bob",
          () => tx`select place from public.gathering_details`,
        )
      )[0].place,
      "Fabricated Street 1",
    );
    await rejects(
      as(tx, "erin", () => tx`select public.join_gathering(${g.id})`),
      /full/,
    );
    assert.equal(
      (
        await as(
          tx,
          "erin",
          () => tx`select place from public.gathering_details`,
        )
      ).length,
      0,
    );
    // Invite-only gatherings are invisible until you're invited.
    const [p] = await as(
      tx,
      "alice",
      () => tx`insert into public.gatherings (title, visibility, starts_at, ends_at)
      values ('Private', 'invite_only', now() + interval '1 day', now() + interval '1 day 2 hours') returning id`,
    );
    assert.equal(
      (
        await as(
          tx,
          "erin",
          () => tx`select id from public.gatherings where id = ${p.id}`,
        )
      ).length,
      0,
    );
    await as(
      tx,
      "alice",
      () =>
        tx`select public.invite_to_gathering(${p.id}, ${[ids.erin]}::uuid[])`,
    );
    assert.equal(
      (
        await as(
          tx,
          "erin",
          () => tx`select id from public.gatherings where id = ${p.id}`,
        )
      ).length,
      1,
    );
    await rejects(
      as(
        tx,
        "bob",
        () =>
          tx`update public.gatherings set title = 'Mine' where id = ${g.id} returning id`,
      ).then((r) => {
        if (!r.length) throw new Error("no effect");
      }),
      /no effect/,
    );
  }));

test("concierge requests are private to the member, and notes to staff", () =>
  scenario(async (tx) => {
    const [r] = await as(
      tx,
      "alice",
      () =>
        tx`insert into public.concierge_requests (category, title) values ('dining', 'Table for two') returning id`,
    );
    assert.equal(
      (await as(tx, "bob", () => tx`select id from public.concierge_requests`))
        .length,
      0,
    );
    await rejects(
      as(
        tx,
        "alice",
        () =>
          tx`insert into public.concierge_requests (category, title, status) values ('dining', 'x', 'confirmed')`,
      ),
      /permission denied/,
    );
    await rejects(
      as(tx, "alice", () => tx`select * from admin.concierge_notes`),
      /permission denied/,
    );
    await tx`insert into admin.staff (user_id, role) values (${ids.founder}, 'founder')`;
    await asStaff(
      tx,
      ids.founder,
      () =>
        tx`select admin.concierge_note(${r.id}, 'Internal: call the restaurant')`,
    );
    const [pid] = await asStaff(
      tx,
      ids.founder,
      () =>
        tx`select admin.concierge_propose(${r.id}, 'Restaurant, 20:00', '', now() + interval '3 days', null, 'Amsterdam') as id`,
    );
    const [plan] = await as(
      tx,
      "alice",
      () => tx`select public.respond_proposal(${pid.id}, true) as id`,
    );
    assert.ok(plan.id);
    const [req] = await as(
      tx,
      "alice",
      () => tx`select status from public.concierge_requests`,
    );
    assert.equal(req.status, "confirmed");
    assert.equal(
      (await as(tx, "alice", () => tx`select id from public.plans`)).length,
      1,
    );
  }));

test("staff functions need a verified staff identity, and members can't reach them", () =>
  scenario(async (tx) => {
    await rejects(
      as(tx, "alice", () => tx`select admin.overview()`),
      /permission denied/,
    );
    await rejects(
      asStaff(tx, null, () => tx`select admin.overview()`),
      /Forbidden/,
    );
    await rejects(
      asStaff(tx, ids.alice, () => tx`select admin.overview()`),
      /Forbidden/,
    );
    await tx`insert into admin.staff (user_id, role) values (${ids.founder}, 'founder'), (${ids.erin}, 'concierge')`;
    const [o] = await asStaff(
      tx,
      ids.founder,
      () => tx`select admin.overview() as o`,
    );
    assert.equal(o.o.members.active, 4);
    // A concierge can't suspend members; the founder can, and it's audited.
    await rejects(
      asStaff(
        tx,
        ids.erin,
        () => tx`select admin.set_status(${ids.bob}, 'suspend', 'test')`,
      ),
      /Forbidden/,
    );
    await asStaff(
      tx,
      ids.founder,
      () =>
        tx`select admin.set_status(${ids.bob}, 'suspend', 'Fabricated test')`,
    );
    const [log] = await tx`select action, actor from admin.actions`;
    assert.equal(log.action, "member.suspend");
    assert.equal(log.actor, ids.founder);
    await rejects(
      asStaff(
        tx,
        ids.founder,
        () => tx`select admin.set_status(${ids.founder}, 'suspend', 'x')`,
      ),
      /founder/,
    );
    await rejects(
      asStaff(
        tx,
        ids.founder,
        () => tx`select admin.bootstrap_founder('founder@example.test', 'Joris Example')`,
      ),
      /permission denied/,
    );
  }));

/** A fabricated application, approved unless told otherwise. */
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
async function account(tx: Tx, email: string) {
  const id = uuid();
  await tx`insert into auth.users (id, email, aud, role) values (${id}, ${email}, 'authenticated', 'authenticated')`;
  return id;
}
const founder = (tx: Tx) => tx`insert into admin.staff (user_id, role) values (${ids.founder}, 'founder')`;
const server = <T,>(tx: Tx, fn: () => Promise<T>) => asStaff(tx, null, fn);
const right = "a".repeat(64);
const wrong = "b".repeat(64);

test("invitations: approved applicants only, single use, for the invited address, and locked after five wrong tries", () =>
  scenario(async (tx) => {
    await founder(tx);
    const waiting = await application(tx, "early@example.test", "Received");
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.creatable(${waiting})`), /Approve/);
    const app = await application(tx, "fern@example.test");
    const [{ c }] = await asStaff(tx, ids.founder, () => tx`select admin.creatable(${app}) as c`);
    assert.deepEqual([c.email, c.user], ["fern@example.test", null]);
    // Only what a profile can start from: never the motivation, phone number, referral or review.
    assert.deepEqual(Object.keys(c.answers).sort(), ["city", "country", "countryCode", "fullName", "industries", "instagram",
      "linkedin", "projects", "region", "role", "website"]);
    const fern = await account(tx, "fern@example.test");
    const other = await account(tx, "someone@example.test");
    const draft = { first_name: "Fern", last_name: "Example", city: "Utrecht", country: "Netherlands", country_code: "NL" };
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.create_member(${app}, ${other}, ${tx.json(draft)})`), /mismatch/);
    const [n] = await asStaff(tx, ids.founder, () => tx`select admin.create_member(${app}, ${fern}, ${tx.json(draft)}, 'First ten') as n`);
    assert.ok(n.n > 1, "never number 1");
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.create_member(${app}, ${fern}, ${tx.json(draft)})`), /already has/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.invitee('FERN@example.test')`), /already has an invitation/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.invitee('alice@example.test')`), /already a member/);

    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${fern}, ${right})`);
    const [record] = await asStaff(tx, ids.founder, () => tx`select admin.member(${fern}) as m`);
    assert.ok(!JSON.stringify(record.m).includes(right), "staff never see the hash");
    assert.ok(!JSON.stringify(record.m).includes("Private motivation"), "answers stay in the application");
    const check = (email: string, hash: string) =>
      server(tx, () => tx`select admin.redeem_code(${email}, ${hash}) as who`).then((r) => r[0].who);
    assert.equal(await check("alice@example.test", right), null, "not for another address");
    for (let i = 0; i < 4; i++) assert.equal(await check("fern@example.test", wrong), null);
    assert.equal(await check("Fern@Example.test", right), fern);
    assert.equal(await check("fern@example.test", right), null, "once");
    assert.equal((await tx`select status from public.members where id = ${fern}`)[0].status, "onboarding");
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.issue_code(${fern}, ${wrong})`), /already been used/);

    // Five wrong tries close a code, even for the right one after that.
    const iris = await account(tx, "iris@example.test");
    await asStaff(tx, ids.founder, () => tx`select admin.create_member(null, ${iris}, ${tx.json({ first_name: "Iris" })})`);
    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${iris}, ${right})`);
    for (let i = 0; i < 5; i++) await check("iris@example.test", wrong);
    assert.equal(await check("iris@example.test", right), null);
    // Reissuing opens it again; withdrawing or running out closes it.
    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${iris}, ${right})`);
    await asStaff(tx, ids.founder, () => tx`select admin.revoke_code(${iris})`);
    assert.equal(await check("iris@example.test", right), null);
    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${iris}, ${right})`);
    await tx`update admin.access_codes set expires_at = now() - interval '1 minute' where member_id = ${iris}`;
    assert.equal(await check("iris@example.test", right), null);
    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${iris}, ${right})`);
    await asStaff(tx, ids.founder, () => tx`select admin.change_setting('invitations', 'false')`);
    assert.equal(await check("iris@example.test", right), null, "invitations paused");
  }));

test("setting up: resumable, invisible until finished, and complete before it opens", () =>
  scenario(async (tx) => {
    await founder(tx);
    const iris = await account(tx, "iris@example.test");
    await asStaff(tx, ids.founder, () => tx`select admin.create_member(null, ${iris}, ${tx.json({ first_name: "Iris", last_name: "Example" })})`);
    await asStaff(tx, ids.founder, () => tx`select admin.issue_code(${iris}, ${right})`);
    await rejects(as(tx, { id: iris }, () => tx`select public.onboarding_reached('name', 'photo')`), /Not available/);
    await server(tx, () => tx`select admin.redeem_code('iris@example.test', ${right})`);
    const me = <T,>(fn: () => Promise<T>) => as(tx, { id: iris }, fn);
    await me(() => tx`update public.profiles set handle = 'iris' where member_id = ${iris}`);
    await me(() => tx`select public.onboarding_reached('name', 'photo')`);
    assert.equal((await me(() => tx`select onboarding_step from public.members`))[0].onboarding_step, "photo");
    assert.equal((await me(() => tx`select id from public.people`)).length, 0, "sees nobody yet");
    assert.equal((await as(tx, "alice", () => tx`select id from public.people where id = ${iris}`)).length, 0, "and nobody sees them");
    await rejects(me(() => tx`insert into public.posts (body) values ('Early')`), /row-level security/);
    await rejects(me(() => tx`select public.finish_onboarding()`), /city and country/);
    await me(() => tx`update public.profiles set city = 'Porto', country = 'Portugal', country_code = 'PT' where member_id = ${iris}`);
    await rejects(me(() => tx`select public.finish_onboarding()`), /what you do/);
    await me(() => tx`update public.profiles set headline = 'Architect' where member_id = ${iris}`);
    await me(() => tx`select public.finish_onboarding()`);
    assert.equal((await as(tx, "alice", () => tx`select id from public.people where id = ${iris}`)).length, 1);
    await rejects(me(() => tx`select public.finish_onboarding()`), /Not available/);
  }));

test("switches are enforced in the database, and staff can still get in", () =>
  scenario(async (tx) => {
    await founder(tx);
    const set = (key: string, value: unknown) => asStaff(tx, ids.founder, () => tx`select admin.change_setting(${key}, ${tx.json(value as never)})`);
    await rejects(as(tx, "alice", () => tx`select * from private.settings`), /permission denied/);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.change_setting('beta', 'false')`), /Forbidden/);
    await rejects(set("beta", 3), /doesn't fit/);
    await rejects(set("invitation_days", 60), /doesn't fit/);
    await set("concierge", false);
    await rejects(as(tx, "alice", () => tx`insert into public.concierge_requests (category, title) values ('dining', 'x')`), /row-level security/);
    await set("feed", false);
    await rejects(as(tx, "alice", () => tx`insert into public.posts (body) values ('x')`), /row-level security/);
    await set("messaging", false);
    await rejects(as(tx, "alice", () => tx`select public.start_conversation(${ids.bob}, 'x', ${uuid()})`), /isn't open/);
    await set("gatherings", false);
    await rejects(as(tx, "alice", () => tx`insert into public.gatherings (title, starts_at, ends_at) values ('x', now() + interval '1 day', now() + interval '25 hours')`), /row-level security/);
    await set("discovery", false);
    assert.equal((await as(tx, "alice", () => tx`select * from public.find_people('')`)).length, 0);
    for (const [key, value] of [["maintenance", true], ["member_access", false]] as const) {
      await set(key, value);
      // Their own profile stays theirs to read; everyone else disappears.
      assert.deepEqual((await as(tx, "alice", () => tx`select id from public.people`)).map((r) => r.id), [ids.alice], key);
      assert.ok((await as(tx, "founder", () => tx`select id from public.people`)).length > 1, "staff during " + key);
      await set(key, !value);
    }
    const log = await tx`select note from admin.actions where action = 'setting.changed'`;
    assert.ok(log.some((l) => l.note === "maintenance: false to true"));
  }));

test("replies, photos and saved posts keep to their owner and thread", () =>
  scenario(async (tx) => {
    const photo = `${ids.alice}/${uuid()}.jpg`;
    const [post] = await as(tx, "alice", () => tx`insert into public.posts (body, media) values ('Two photos', ${[photo, photo]}) returning id`);
    await rejects(as(tx, "bob", () => tx`insert into public.posts (body, media) values ('Not mine', ${[photo]})`), /check constraint/);
    const [c] = await as(tx, "bob", () => tx`insert into public.comments (post_id, body) values (${post.id}, 'First') returning id`);
    const [r] = await as(tx, "erin", () => tx`insert into public.comments (post_id, parent_id, body) values (${post.id}, ${c.id}, 'Reply') returning id`);
    await rejects(as(tx, "alice", () => tx`insert into public.comments (post_id, parent_id, body) values (${post.id}, ${r.id}, 'Too deep')`), /isn't available/);
    const kinds = async (who: "alice" | "bob") => (await as(tx, who, () => tx`select kind from public.notifications order by created_at, kind`)).map((n) => n.kind);
    assert.deepEqual(await kinds("bob"), ["comment.reply"]);
    assert.deepEqual(await kinds("alice"), ["post.comment", "post.comment"]);
    // A second comment from the same person while the first is unread adds no second line.
    await as(tx, "bob", () => tx`insert into public.comments (post_id, body) values (${post.id}, 'Again')`);
    assert.equal((await kinds("alice")).length, 2);
    await as(tx, "bob", () => tx`insert into public.saved_posts (post_id) values (${post.id})`);
    assert.equal((await as(tx, "alice", () => tx`select * from public.saved_posts`)).length, 0, "the author isn't told");
    await as(tx, "alice", () => tx`update public.member_settings set notify_replies = false where member_id = ${ids.alice}`);
    await as(tx, "founder", () => tx`insert into public.comments (post_id, body) values (${post.id}, 'Quiet')`);
    assert.equal((await kinds("alice")).length, 2, "a category that is off stays quiet");
  }));

test("photos in messages: only in an accepted conversation, and gone when deleted", () =>
  scenario(async (tx) => {
    await as(tx, "alice", () => tx`select public.request_connection(${ids.bob})`);
    await as(tx, "bob", () => tx`select public.respond_connection(${ids.alice}, true)`);
    const [{ cid }] = await as(tx, "alice", () => tx`select public.start_conversation(${ids.bob}, 'Hi', ${uuid()}) as cid`);
    const photo = `${ids.alice}/${uuid()}.jpg`;
    const [m] = await as(tx, "alice", () => tx`select (public.send_message(${cid}, '', ${uuid()}, ${photo})).id`);
    await rejects(as(tx, "bob", () => tx`select public.send_message(${cid}, '', ${uuid()}, ${photo})`), /check constraint/);
    await rejects(as(tx, "alice", () => tx`select public.send_message(${cid}, '', ${uuid()})`), /check constraint/);
    assert.equal((await as(tx, "bob", () => tx`select last_photo from public.inbox()`))[0].last_photo, true);
    await tx`insert into storage.objects (bucket_id, name) values ('chat', ${photo})`;
    const readable = (who: "bob" | "erin") => as(tx, who, () => tx`select name from storage.objects where bucket_id = 'chat'`).then((r) => r.length);
    assert.equal(await readable("bob"), 1);
    assert.equal(await readable("erin"), 0);
    await as(tx, "alice", () => tx`select public.delete_message(${m.id})`);
    assert.equal(await readable("bob"), 0);
  }));

test("discovery finds what a member shows, and nothing they hide", () =>
  scenario(async (tx) => {
    await as(tx, "bob", () => tx`update public.profiles set specialties = ${["Brand strategy", " "]}, city = 'Lisbon', country_code = 'PT', show_communities = 'only_me' where member_id = ${ids.bob}`);
    const find = (words: string, more = tx``) => as(tx, "alice", () => tx`select id from public.find_people(${words} ${more})`).then((r) => r.map((x) => x.id));
    assert.deepEqual(await find("brand lisbon"), [ids.bob]);
    assert.deepEqual(await find("@bob"), [ids.bob]);
    assert.deepEqual(await find("100%"), []);
    assert.deepEqual(await find("", tx`, in_country => 'PT'`), [ids.bob]);
    assert.ok(!(await find("", tx`, in_community => 'founders'`)).includes(ids.bob), "a hidden section isn't searchable");
    // Alice and Bob both know Erin.
    for (const who of ["alice", "bob"] as const) {
      await as(tx, who, () => tx`select public.request_connection(${ids.erin})`);
      await as(tx, "erin", () => tx`select public.respond_connection(${ids[who]}, true)`);
    }
    assert.deepEqual((await as(tx, "alice", () => tx`select public.mutual_connections(${ids.bob}) as id`)).map((r) => r.id), [ids.erin]);
    assert.deepEqual(await find("", tx`, with_mutual => true`), [ids.bob]);
    const intro = await as(tx, "alice", () => tx`select * from public.introductions()`);
    assert.ok(intro.some((i) => i.id === ids.bob && i.mutual === 1));
    assert.ok(!intro.some((i) => i.id === ids.erin), "already connected");
    await as(tx, "erin", () => tx`update public.profiles set visibility = 'only_me' where member_id = ${ids.erin}`);
    assert.equal((await as(tx, "alice", () => tx`select public.mutual_connections(${ids.bob})`)).length, 0);
  }));

test("feedback reaches staff; members can't see its handling or anyone else's", () =>
  scenario(async (tx) => {
    await founder(tx);
    await as(tx, "alice", () => tx`insert into public.feedback (kind, body, screen) values ('bug', 'The button is stuck', '/app/today')`);
    assert.equal((await as(tx, "bob", () => tx`select id from public.feedback`)).length, 0);
    await rejects(as(tx, "alice", () => tx`select staff_note from public.feedback`), /permission denied/);
    await rejects(as(tx, "alice", () => tx`insert into public.feedback (kind, body) values ('survey', '')`), /row-level security/);
    const [f] = await asStaff(tx, ids.founder, () => tx`select * from admin.feedback('open')`);
    assert.equal(f.member_name, "Alice Example");
    await asStaff(tx, ids.founder, () => tx`select admin.update_feedback(${f.id}, 'resolved', 'high', 'bug', 'Fixed')`);
    assert.equal((await asStaff(tx, ids.founder, () => tx`select * from admin.feedback('open')`)).length, 0);
  }));

test("announcements go to everyone or one group, and can be withdrawn", () =>
  scenario(async (tx) => {
    await founder(tx);
    await asStaff(tx, ids.founder, () => tx`select admin.describe_member(${ids.alice}, 'First ten', false)`);
    const [{ a }] = await asStaff(tx, ids.founder, () => tx`select admin.announce('Hello', 'For the first ten.', 'First ten') as a`);
    assert.equal(a.members, 1);
    assert.equal((await as(tx, "alice", () => tx`select id from public.announcements`)).length, 1);
    assert.equal((await as(tx, "bob", () => tx`select id from public.announcements`)).length, 0);
    await asStaff(tx, ids.founder, () => tx`select admin.withdraw_announcement(${a.id})`);
    assert.equal((await as(tx, "alice", () => tx`select id from public.announcements`)).length, 0);
    assert.equal((await as(tx, "alice", () => tx`select id from public.notifications where kind = 'announcement.published'`)).length, 0);
  }));

test("figures leave out the team and test accounts, and hold no content", () =>
  scenario(async (tx) => {
    await founder(tx);
    await tx`update public.members set joined_at = now() - interval '3 days'`;
    for (const who of ["alice", "bob", "founder"] as const) await as(tx, who, () => tx`select public.note_activity()`);
    await as(tx, "alice", () => tx`select public.note_activity('search')`);
    await as(tx, "alice", () => tx`select public.request_connection(${ids.bob})`);
    await as(tx, "bob", () => tx`select public.respond_connection(${ids.alice}, true)`);
    const [{ cid }] = await as(tx, "alice", () => tx`select public.start_conversation(${ids.bob}, 'A very private line', ${uuid()}) as cid`);
    await as(tx, "bob", () => tx`select public.send_message(${cid}, 'And its answer', ${uuid()})`);
    const read = () => asStaff(tx, ids.founder, () => tx`select admin.analytics(current_date - 7, current_date) as a`).then((r) => r[0].a);
    const all = await read();
    assert.equal(all.engagement.active_today, 2);
    assert.equal(all.engagement.searches, 1);
    assert.equal(all.connection.reciprocal, 1);
    assert.equal(all.connection.answered, 1);
    assert.equal(all.connection.talked, 1);
    assert.equal(all.retention[0].back, 2);
    assert.equal(all.daily.length, 8);
    assert.ok(!/private line|answer"|Alice/.test(JSON.stringify(all)));
    await asStaff(tx, ids.founder, () => tx`select admin.describe_member(${ids.bob}, '', true)`);
    const without = await read();
    assert.equal(without.engagement.active_today, 1);
    assert.equal(without.connection.reciprocal, 0);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.analytics(current_date, current_date)`), /Forbidden/);
  }));

test("a member's export holds their own data and nobody else's words", () =>
  scenario(async (tx) => {
    await as(tx, "alice", () => tx`select public.request_connection(${ids.bob})`);
    await as(tx, "bob", () => tx`select public.respond_connection(${ids.alice}, true)`);
    const [{ cid }] = await as(tx, "alice", () => tx`select public.start_conversation(${ids.bob}, 'Mine', ${uuid()}) as cid`);
    await as(tx, "bob", () => tx`select public.send_message(${cid}, 'Written by Bob', ${uuid()})`);
    const [{ e }] = await as(tx, "alice", () => tx`select public.export_my_data() as e`);
    const text = JSON.stringify(e);
    assert.equal(e.account.email, "alice@example.test");
    assert.equal(e.messages.length, 1);
    assert.ok(!text.includes("Written by Bob") && !text.includes("bob@example.test"));
    await rejects(as(tx, "carol", () => tx`select public.export_my_data()`), /Not available/);
  }));

test("roles: only the founder grants them, never to themselves, and never the founder role", () =>
  scenario(async (tx) => {
    await founder(tx);
    await asStaff(tx, ids.founder, () => tx`select admin.set_role(${ids.alice}, 'admin')`);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.set_role(${ids.bob}, 'admin')`), /Forbidden/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_role(${ids.bob}, 'founder')`), /Unknown role/);
    await rejects(asStaff(tx, ids.founder, () => tx`select admin.set_role(${ids.founder}, '')`), /own role/);
    await asStaff(tx, ids.founder, () => tx`select admin.set_role(${ids.bob}, 'moderator')`);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.set_status(${ids.bob}, 'suspend', 'x')`), /Only the founder/);
    await asStaff(tx, ids.founder, () => tx`select admin.set_role(${ids.alice}, '')`);
    await rejects(asStaff(tx, ids.alice, () => tx`select admin.overview()`), /Forbidden/);
  }));

test("an ended membership is up for deletion after 90 days, and only then", () =>
  scenario(async (tx) => {
    await founder(tx);
    const due = async () => (await server(tx, () => tx`select id from admin.departed() id`)).map((r) => r.id);
    await asStaff(tx, ids.founder, () => tx`select admin.set_status(${ids.bob}, 'revoke', 'Fabricated')`);
    assert.deepEqual(await due(), []);
    await tx`update public.members set status_changed_at = now() - interval '91 days'`;
    assert.deepEqual(await due(), [ids.bob]);
    await rejects(as(tx, "alice", () => tx`select admin.departed()`), /permission denied/);
  }));

test("every table has row-level security and a place in the backup", async () => {
  const open = await sql`select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'private', 'admin') and not c.relrowsecurity`;
  assert.deepEqual(open.map((t) => t.name), []);
  const { platformTables, notBackedUp } = await import("../../lib/backup-tables.mjs");
  const all = await sql`select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'private', 'admin') order by 1`;
  assert.deepEqual([...platformTables, ...notBackedUp].sort(), all.map((t) => t.name).sort());
});

test("members can reach only the functions made for them", async () => {
  const reachable = await sql`select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`;
  assert.deepEqual(reachable.map((r) => r.name), []);
  const [{ admin }] = await sql`select count(*)::int as admin from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'admin' and has_function_privilege('authenticated', p.oid, 'execute')`;
  assert.equal(admin, 0);
});

test("functions that write are volatile, so PostgREST doesn't run them read-only", async () => {
  const writers = await sql`
    select n.nspname || '.' || p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private', 'admin') and p.provolatile <> 'v'
      and p.prosrc ~* '\\m(insert|update|delete)\\M|throttle\\(|notify\\('`;
  assert.deepEqual(writers.map((w) => w.name), []);
});

test("push subscriptions only point at the browsers' push services", () =>
  scenario(async (tx) => {
    await rejects(
      as(tx, "alice", () => tx`insert into public.push_subscriptions (endpoint, p256dh, auth)
        values ('https://attacker.example/collect', 'k', 'a')`),
      /check constraint/,
    );
    await as(tx, "alice", () => tx`insert into public.push_subscriptions (endpoint, p256dh, auth)
      values ('https://fcm.googleapis.com/fcm/send/fabricated', 'k', 'a')`);
    const mine = await as(tx, "alice", () => tx`select endpoint from public.push_subscriptions`);
    assert.equal(mine.length, 1);
    assert.equal((await as(tx, "bob", () => tx`select endpoint from public.push_subscriptions`)).length, 0);
  }));
