// The founder's side of the backups: make the key, open a backup, put one back.
//   npm run backup key                 a new key pair; the private key goes to the clipboard only
//   npm run backup login <certificate> sets up the backup's database login, tests it and copies its address
//   npm run backup check <file.age>    opens a backup and prints how much is in it, never what
//   npm run backup restore <file.age>  fills an empty database that has all migrations
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { gunzipSync } from "node:zlib";
import { Decrypter, generateX25519Identity, identityToRecipient } from "age-encryption";
import postgres from "postgres";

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

async function open(file) {
  if (!file) stop("Name the backup file, for example: npm run backup check ~/Downloads/backup.age");
  const sealed = readFileSync(file);
  if (!sealed.subarray(0, 22).equals(Buffer.from("age-encryption.org/v1\n")))
    stop("This isn't a backup file, or the download didn't finish. Download it again.");
  const decrypter = new Decrypter();
  const secret = await ask("Paste the private key (it stays hidden), then press Enter: ", "BACKUP_PRIVATE_KEY");
  let mine;
  try {
    decrypter.addIdentity(secret);
    mine = await identityToRecipient(secret);
  } catch {
    stop("That isn't a private key. It starts with AGE-SECRET-KEY-1.");
  }
  let text;
  try {
    text = gunzipSync(await decrypter.decrypt(sealed)).toString("utf8");
  } catch {
    /* The public key isn't secret: comparing it with BACKUP_KEY in Vercel shows which half is wrong. */
    stop(`This key doesn't open this file. Your private key belongs to this public key:
  ${mine}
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
  for (const [table, total] of Object.entries(counts)) console.log(`  ${table.padEnd(13)}${total}`);
  return rows;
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
  /* Reviewers belong to a Supabase project, so they are listed again by hand and not copied. */
  const order = ["applications", "history", "emails", "problems", "audit"];
  try {
    await sql.begin(async (tx) => {
      for (const table of order) {
        const [{ used }] = await tx`select exists(select from intake.${tx(table)}) as used`;
        if (used) throw new Error(`intake.${table} already has rows. Restore only into an empty database.`);
      }
      for (const table of order)
        for (let i = 0; i < rows[table].length; i += 200)
          await tx`insert into intake.${tx(table)} ${table === "audit" ? tx`overriding system value` : tx``}
            select * from jsonb_populate_recordset(null::intake.${tx(table)}, ${tx.json(rows[table].slice(i, i + 200))})`;
      await tx`select setval(pg_get_serial_sequence('intake.audit','id'), greatest((select max(id) from intake.audit), 1))`;
      for (const table of order) {
        const [{ n }] = await tx`select count(*)::int as n from intake.${tx(table)}`;
        if (n !== rows[table].length) throw new Error(`intake.${table} came back incomplete.`);
      }
    });
  } catch (error) {
    /* A database error can quote a row, so only our own messages and the code are shown. */
    stop("Nothing was restored. " + (error.code ? "Database error " + error.code : error.message));
  } finally {
    await sql.end();
  }
  console.log(`Restored. Two things to do before the site uses this database:
  1. Delete again every application you erased after this backup was made.
  2. Add the reviewers to intake.admins (docs/OPERATIONS.md).`);
}

const [command, file] = process.argv.slice(2);
if (command === "key") await key();
else if (command === "login") await login(file);
else if (command === "check") await open(file);
else if (command === "restore") await restore(file);
else stop("Use: npm run backup key | login <certificate> | check <file> | restore <file>");
