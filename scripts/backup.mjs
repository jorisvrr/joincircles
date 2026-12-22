// The founder's side of the backups: make the key, open a backup, put one back.
//   npm run backup key                 a new key pair; the private key goes to the clipboard only
//   npm run backup login <certificate> sets up the backup's database login, tests it and copies its address
//   npm run backup check <file.age>    opens a backup and prints how much is in it, never what
//   npm run backup restore <file.age>  fills an empty database that has all migrations
//   npm run backup photos [folder]     puts the encrypted copies of members' photos back into Storage
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { gunzipSync } from "node:zlib";
import { Decrypter, generateX25519Identity, identityToRecipient } from "age-encryption";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { get, list } from "@vercel/blob";
import { platformTables } from "../lib/backup-tables.mjs";

const stop = (message) => {
  console.error(message);
  process.exit(1);
};
/** Asks without showing what is typed or pasted. */
function ask(question, variable) {
  if (variable && process.env[variable]) return process.env[variable].trim();
  if (!process.stdin.isTTY) stop(variable ? `Set ${variable}, or run this in a terminal.` : "Run this in a terminal.");
  return new Promise((done) => {
    const line = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    line.question(question, (answer) => {
      line.close();
      console.log();
      done(answer.trim());
    });
    line._writeToOutput = () => {};
  });
}

const copy = (text) => process.platform === "darwin" && spawnSync("pbcopy", { input: text }).status === 0;

async function login(certificate) {
  if (!certificate) stop("Name Supabase's certificate file, for example: npm run backup login ~/Downloads/prod-ca-2021.crt");
  const ca = readFileSync(certificate, "utf8");
  const password = randomBytes(32).toString("hex");
  if (!copy(`alter role circles_backup with password '${password}';`)) stop("This needs a Mac: the password is only ever placed on the clipboard.");
  await ask("1. A line of SQL is on your clipboard. Paste it into a new query in Supabase's SQL Editor and press Run.\n   Don't save the query. Then come back and press Enter. ");
  const uri = await ask("2. In Supabase choose Connect, Direct, Transaction pooler. Copy the address, paste it here\n   (it stays hidden) and press Enter. ");
  const [, project, host] = uri.match(/^postgres(?:ql)?:\/\/[a-z_]+(\.[a-z0-9]+)?:.*@([a-z0-9.-]+:\d+)\/postgres/) ?? [];
  if (!host) stop("That isn't the address. It starts with postgresql:// and ends with /postgres.");
  /* The direct address works from a Mac but not from Vercel: Supabase serves it over IPv6 only. */
  if (/^db\./.test(host) || !project)
    stop("That's the direct address, which Vercel can't reach. Choose Transaction pooler: that address contains pooler.supabase.com and ends with :6543/postgres. Then start again.");
  const url = `postgresql://circles_backup${project ?? ""}:${password}@${host}/postgres`;
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10, ssl: { ca, rejectUnauthorized: true } });
  try {
    await sql`select count(*) from intake.applications`;
  } catch (error) {
    stop(`It doesn't work yet (${error.code ?? "no connection"}). Did the SQL run without an error? Start again.`);
  } finally {
    await sql.end();
  }
  copy(url);
  console.log("3. It works. The address is on your clipboard: paste it into Vercel as BACKUP_DATABASE_URL.");
}

async function key() {
  const secret = await generateX25519Identity();
  if (!copy(secret)) stop("This needs a Mac: the private key is only ever placed on the clipboard.");
  console.log(`The PRIVATE key is on your clipboard. Paste it into your password manager now.
Without it no backup can ever be opened, and nobody can recover it for you.

The public key below goes into Vercel as BACKUP_KEY. It isn't secret:

${await identityToRecipient(secret)}`);
}

/** The private key, asked once and checked before anything else happens. */
async function identity() {
  const secret = await ask("Paste the private key (it stays hidden), then press Enter: ", "BACKUP_PRIVATE_KEY");
  const decrypter = new Decrypter();
  let recipient;
  try {
    decrypter.addIdentity(secret);
    recipient = await identityToRecipient(secret);
  } catch {
    stop("That isn't a private key. It starts with AGE-SECRET-KEY-1.");
  }
  return { decrypter, recipient };
}

/**
 * Members' photos, from the copies the website keeps in Vercel's private storage (or from a folder of
 * them), back into a Supabase project's Storage. Files that are already there are replaced by the copy.
 */
async function photos(folder) {
  const { decrypter } = await identity();
  let names;
  let read;
  if (folder) {
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) stop("That isn't a folder.");
    names = readdirSync(folder, { recursive: true }).filter((n) => n.endsWith(".age"));
    read = async (name) => readFileSync(join(folder, name));
  } else {
    const token = await ask("Paste the read-write token of the store circles-backups (Vercel, Storage, .env.local): ", "BLOB_READ_WRITE_TOKEN");
    names = [];
    let cursor;
    do {
      const page = await list({ prefix: "photos/", cursor, token });
      names.push(...page.blobs.map((b) => b.pathname.slice("photos/".length)));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    read = async (name) => {
      const blob = await get("photos/" + name, { access: "private", token, useCache: false });
      return new Uint8Array(await new Response(blob.stream).arrayBuffer());
    };
  }
  const url = await ask("Paste the new project's URL (https://….supabase.co): ", "RESTORE_SUPABASE_URL");
  const key = await ask("Paste a secret key of that project (sb_secret_…, it stays hidden): ", "RESTORE_SUPABASE_SECRET_KEY");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const types = { jpg: "image/jpeg", webp: "image/webp", png: "image/png" };
  let done = 0;
  for (const name of names) {
    const path = name.replaceAll("\\", "/").slice(0, -4);
    const [bucket, member, file] = path.split("/");
    if (!/^(avatars|media|chat|feedback)$/.test(bucket) || !/^[0-9a-f-]{36}$/.test(member) || !/^[a-z0-9-]{8,64}[.](jpg|webp|png)$/.test(file ?? ""))
      stop(`Not a photo copy: ${name}. Nothing after the first ${done} was put back.`);
    let bytes;
    try {
      bytes = await decrypter.decrypt(await read(name));
    } catch {
      stop(`This key doesn't open ${name}. ${done} photos were put back before it.`);
    }
    const { error } = await supabase.storage.from(bucket).upload(`${member}/${file}`, bytes, { contentType: types[file.split(".").pop()], upsert: true });
    if (error) stop(`Storage refused a photo (${error.statusCode ?? error.status ?? "no answer"}). ${done} were put back before it; run this again to go on.`);
    done++;
  }
  console.log(`Put back ${done} photos.`);
}

async function open(file) {
  if (!file) stop("Name the backup file, for example: npm run backup check ~/Downloads/backup.age");
  const sealed = readFileSync(file);
  if (!sealed.subarray(0, 22).equals(Buffer.from("age-encryption.org/v1\n")))
    stop("This isn't a backup file, or the download didn't finish. Download it again.");
  const { decrypter, recipient } = await identity();
  let text;
  try {
    text = gunzipSync(await decrypter.decrypt(sealed)).toString("utf8");
  } catch {
    /* The public key isn't secret: comparing it with BACKUP_KEY in Vercel shows which half is wrong. */
    stop(`This key doesn't open this file. Your private key belongs to this public key:
  ${recipient}
If BACKUP_KEY in Vercel is different, backups are being made for another key: put this one in Vercel.
If it's the same, this file was made before BACKUP_KEY was last changed: try a newer one.`);
  }
  const [head, ...lines] = text.split("\n");
  const { format, created, counts } = JSON.parse(head);
  if (format !== 1) stop("This backup was made by a newer version of the site.");
  const rows = Object.fromEntries(Object.keys(counts).map((table) => [table, []]));
  for (const line of lines) {
    const { table, row } = JSON.parse(line);
    rows[table].push(row);
  }
  for (const [table, total] of Object.entries(counts))
    if (rows[table].length !== total) stop(`Incomplete: ${table} should have ${total} rows and has ${rows[table].length}.`);
  console.log(`Made ${new Date(created).toLocaleString("en-GB")}. Complete and readable:`);
  for (const [table, total] of Object.entries(counts)) console.log(`  ${table.padEnd(30)}${total}`);
  return rows;
}

/** Puts rows back exactly as they were: generated columns are left to the database, numbering goes on. */
async function fill(tx, name, rows) {
  const [schema, table] = name.split(".");
  const columns = await tx`select column_name as name, is_identity = 'YES' as numbered from information_schema.columns
    where table_schema = ${schema} and table_name = ${table} and is_generated = 'NEVER' order by ordinal_position`;
  const list = tx(columns.map((c) => c.name));
  const numbered = columns.find((c) => c.numbered);
  for (let i = 0; i < rows.length; i += 200)
    await tx`insert into ${tx(name)} (${list}) ${numbered ? tx`overriding system value` : tx``}
      select ${list} from jsonb_populate_recordset(null::${tx(name)}, ${tx.json(rows.slice(i, i + 200))})`;
  if (numbered && rows.length)
    await tx`select setval(pg_get_serial_sequence(${name}, ${numbered.name}), (select max(${tx(numbered.name)}) from ${tx(name)}))`;
  const [{ n }] = await tx`select count(*)::int as n from ${tx(name)}`;
  if (n !== rows.length) throw new Error(`${name} came back incomplete.`);
}

/**
 * The member platform: accounts first, without a password, then every table with its triggers resting,
 * so nobody is notified about something that happened long ago.
 */
async function restorePlatform(tx, rows, members) {
  const [{ used }] = await tx`select exists(select from public.members) as used`;
  if (used) throw new Error("public.members already has rows. Restore only into an empty database.");
  const taken = await tx`select u.id from auth.users u where lower(u.email) = any(${rows.accounts.map((a) => a.email)})`;
  if (taken.length) throw new Error("Some of these accounts already exist here. Restore only into an empty project.");
  for (const { id, email, created_at } of rows.accounts) {
    await tx`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email}, now(), ${created_at}, now(),
        '{"provider":"email","providers":["email"]}', '{}', '', '', '', '')`;
    await tx`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (${id}, ${id}, ${tx.json({ sub: id, email, email_verified: true })}, 'email', null, now(), now())`;
  }
  for (const name of members) await tx`alter table ${tx(name)} disable trigger user`;
  /* What the migrations put there makes way for what was there. */
  for (const name of [...members].reverse()) await tx`delete from ${tx(name)}`;
  for (const name of members) {
    const oldest = (a, b) => String(a.created_at).localeCompare(String(b.created_at));
    await fill(tx, name, name === "public.comments" ? [...rows[name]].sort(oldest) : rows[name]);
  }
  for (const name of members) await tx`alter table ${tx(name)} enable trigger user`;
  await tx`select setval('public.membership_number', (select greatest(max(number), 1) from public.members))`;
  await tx`insert into intake.admins ${tx(rows.admins.map(({ user_id }) => ({ user_id })))} on conflict do nothing`;
}

async function restore(file) {
  const rows = await open(file);
  const url = await ask("Paste the database owner's connection address (it stays hidden): ", "RESTORE_DATABASE_URL");
  const local = ["127.0.0.1", "localhost"].includes(URL.parse(url)?.hostname);
  const ca = process.env.RESTORE_CA_FILE;
  if (!local && !ca) stop("Set RESTORE_CA_FILE to Supabase's certificate file first.");
  const sql = postgres(url, {
    max: 1,
    prepare: false,
    onnotice: () => {},
    ssl: ca ? { ca: readFileSync(ca, "utf8"), rejectUnauthorized: true } : false,
  });
  const order = ["applications", "history", "emails", "problems", "audit"];
  /* Backups from before the member platform have none of its tables; newer ones have them all. */
  const members = platformTables.filter((name) => rows[name]);
  if (members.length && members.length !== platformTables.length)
    stop("This backup and these migrations don't belong together. Use the version of the site that made it.");
  try {
    await sql.begin(async (tx) => {
      for (const table of order) {
        const [{ used }] = await tx`select exists(select from intake.${tx(table)}) as used`;
        if (used) throw new Error(`intake.${table} already has rows. Restore only into an empty database.`);
      }
      for (const table of order) await fill(tx, "intake." + table, rows[table]);
      if (members.length) await restorePlatform(tx, rows, members);
    });
  } catch (error) {
    /* A database error can quote a row, so only our own messages and the code are shown. */
    stop("Nothing was restored. " + (error.code ? "Database error " + error.code : error.message));
  } finally {
    await sql.end();
  }
  console.log(`Restored. Before the site uses this database:
  1. Delete again every application and account you erased after this backup was made.
  2. ${members.length ? "Passwords and authenticator apps aren't in a backup: everyone, you included, chooses a new password with Forgot password." : "Add the reviewers to intake.admins (docs/OPERATIONS.md)."}${members.length ? "\n  3. Put the photos back with: npm run backup photos" : ""}`);
}

const [command, file] = process.argv.slice(2);
if (command === "key") await key();
else if (command === "login") await login(file);
else if (command === "check") await open(file);
else if (command === "restore") await restore(file);
else if (command === "photos") await photos(file);
else stop("Use: npm run backup key | login <certificate> | check <file> | restore <file> | photos [folder]");
