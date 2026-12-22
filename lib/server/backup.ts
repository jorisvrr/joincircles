import "server-only";
import { gzipSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, put } from "@vercel/blob";
import { Encrypter } from "age-encryption";
import { testVault } from "./config";
import { reader } from "./database";
import { platform } from "./platform";
import { platformTables } from "../backup-tables.mjs";

/** Kept for 29 days by the storage itself, so the notice's 30 days hold even if the schedule stops. */
const DAYS = 29;
const intakeTables = ["applications", "history", "emails", "audit", "problems", "admins"];
/** Member tables keep their full name in the file, so an older backup still reads the same way. */
const tables = () => [
  ...intakeTables.map((name) => ({ name, from: "intake." + name })),
  ...(platform() ? platformTables.map((name) => ({ name, from: name })) : []),
];

/**
 * Everything in the database as one encrypted file. All tables are read at the same moment. The file
 * is encrypted here, for a key whose private half exists only in the founder's password manager:
 * neither this server nor the storage can open it again. See scripts/backup.mjs for reading it.
 * Photos aren't in it: they live in Supabase Storage, and lib/server/photos.ts keeps encrypted copies.
 */
async function seal() {
  const lines: string[] = [];
  const counts: Record<string, number> = {};
  await reader().begin("isolation level repeatable read read only", async (sql) => {
    for (const { name, from } of tables()) {
      const rows = await sql`select to_jsonb(t)::text as row from ${sql.unsafe(from)} t`;
      counts[name] = rows.length;
      for (const { row } of rows) lines.push(`{"table":"${name}","row":${row}}`);
    }
    if (platform()) {
      /* Who has an account, by address. Never a password: after a restore members choose a new one. */
      const rows = await sql`select to_jsonb(a)::text as row from admin.accounts() a`;
      counts.accounts = rows.length;
      for (const { row } of rows) lines.push(`{"table":"accounts","row":${row}}`);
    }
  });
  const head = JSON.stringify({ format: 1, created: new Date().toISOString(), counts });
  const encrypter = new Encrypter();
  encrypter.addRecipient(process.env.BACKUP_KEY!);
  return encrypter.encrypt(gzipSync([head, ...lines].join("\n")));
}

async function store(name: string, file: Uint8Array) {
  const folder = testVault();
  if (folder) {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), file);
    return new Uint8Array(await readFile(join(folder, name)));
  }
  const kept = await put("backups/" + name, Buffer.from(file), {
    access: "private",
    contentType: "application/octet-stream",
    addRandomSuffix: false,
    ttlDays: DAYS,
  });
  if (!kept.expiresAt) throw new Error("backup.never_expires");
  const back = await get(kept.pathname, { access: "private", useCache: false });
  if (back?.statusCode !== 200) throw new Error("backup.unreadable");
  return new Uint8Array(await new Response(back.stream).arrayBuffer());
}

/** Makes one backup and reads it back; it only counts when what is stored is what was sent. */
export async function backup() {
  const file = await seal();
  const name = new Date().toISOString().slice(0, 19).replaceAll(":", "-") + "Z.age";
  const stored = await store(name, file);
  if (Buffer.compare(stored, file)) throw new Error("backup.mismatch");
}
