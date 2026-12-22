import { db, origins } from "@/lib/server/database";

/** Adds to the security record. Never in the way of what someone is doing. */
export async function note(what: string, who: string, h: Headers) {
  await db()`select admin.note_auth(${what},${who},${origins(h)})`.catch(() => console.error("security.not_recorded"));
}
