import "server-only";
import { serviceClient } from "./supabase";

/** Removes a member's files and then the account; the database lets everything they shared go with it. */
export async function eraseMember(member: string) {
  const { storage, auth } = serviceClient();
  for (const bucket of ["avatars", "media", "chat", "feedback"])
    for (;;) {
      const { data, error } = await storage.from(bucket).list(member, { limit: 500 });
      if (error) throw error;
      if (!data.length) break;
      const { error: kept } = await storage.from(bucket).remove(data.map((f) => `${member}/${f.name}`));
      if (kept) throw kept;
    }
  const { error } = await auth.admin.deleteUser(member);
  if (error) throw error;
}
