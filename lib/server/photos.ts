import "server-only";
import { del, list, put } from "@vercel/blob";
import { Encrypter } from "age-encryption";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { testVault } from "./config";
import { serviceClient } from "./supabase";

const buckets = ["avatars", "media", "chat", "feedback"] as const;
const PREFIX = "photos/";
const PAGE = 1000;

/** Every photo in Storage, as bucket/member/file. Each member's files sit in a folder named after them. */
async function originals() {
  const { storage } = serviceClient();
  const found = new Set<string>();
  const each = async (bucket: string, folder: string, take: (name: string, isFile: boolean) => void) => {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await storage.from(bucket).list(folder, { limit: PAGE, offset });
      if (error) throw error;
      for (const item of data) take(item.name, item.id !== null);
      if (data.length < PAGE) return;
    }
  };
  for (const bucket of buckets) {
    const folders: string[] = [];
    await each(bucket, "", (name, isFile) => !isFile && folders.push(name));
    for (const folder of folders) await each(bucket, folder, (name, isFile) => isFile && found.add(`${bucket}/${folder}/${name}`));
  }
  return found;
}

/** Where the encrypted copies live: Vercel's private storage, or a folder in local tests. */
function vault() {
  const folder = testVault();
  if (folder) {
    const root = join(folder, "photos");
    const file = (path: string) => join(root, path + ".age");
    return {
      async kept() {
        const names = (await readdir(root, { recursive: true }).catch(() => [])) as string[];
        return new Set(names.filter((n) => n.endsWith(".age")).map((n) => n.slice(0, -4)));
      },
      async keep(path: string, bytes: Uint8Array) {
        await mkdir(dirname(file(path)), { recursive: true });
        await writeFile(file(path), bytes);
      },
      drop: (path: string) => rm(file(path), { force: true }),
    };
  }
  return {
    async kept() {
      const names = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: PREFIX, cursor, limit: PAGE });
        for (const blob of page.blobs) names.add(blob.pathname.slice(PREFIX.length, -4));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return names;
    },
    async keep(path: string, bytes: Uint8Array) {
      await put(PREFIX + path + ".age", Buffer.from(bytes), {
        access: "private",
        contentType: "application/octet-stream",
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    },
    drop: (path: string) => del(PREFIX + path + ".age"),
  };
}

/**
 * Keeps an encrypted copy of every photo, for the same key as the database backup. A photo is never
 * changed once uploaded (a new one gets a new name), so each is copied once. A copy goes as soon as its
 * original is gone, so a deleted photo or an erased account doesn't live on here. Stops after `budget`
 * milliseconds and answers "later" when photos are still waiting; the next run goes on from there.
 */
export async function copyPhotos(budget = 40_000): Promise<true | "later"> {
  const started = Date.now();
  const store = vault();
  const [have, kept] = await Promise.all([originals(), store.kept()]);
  for (const path of kept) if (!have.has(path)) await store.drop(path);
  const { storage } = serviceClient();
  for (const path of have) {
    if (kept.has(path)) continue;
    if (Date.now() - started > budget) return "later";
    const slash = path.indexOf("/");
    const { data, error } = await storage.from(path.slice(0, slash)).download(path.slice(slash + 1));
    /* Deleted since it was listed: nothing to keep. */
    if (error && [400, 404].includes((error as { status?: number }).status ?? 0)) continue;
    if (error) throw error;
    const encrypter = new Encrypter();
    encrypter.addRecipient(process.env.BACKUP_KEY!);
    await store.keep(path, await encrypter.encrypt(new Uint8Array(await data.arrayBuffer())));
  }
  return true;
}
