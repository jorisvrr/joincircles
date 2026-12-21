import "server-only";
import { z } from "zod";
import { audiences, notificationKinds } from "../platform";
import { friendly } from "./errors";
import type { Viewer } from "./viewer";

const audience = z.enum(Object.keys(audiences) as [keyof typeof audiences]);

/** Notification choices, and, while setting up, who can find and write to this member. */
export async function updateNotifications(v: Viewer, form: FormData, setup = false) {
  const on = (name: string) => form.get(name) === "on";
  const kinds = Object.fromEntries(Object.keys(notificationKinds).map((k) => [k, on(k)])) as Record<
    keyof typeof notificationKinds,
    boolean
  >;
  const read = z
    .object({
      message_audience: z.enum(["connections", "requests"]),
      preview: z.enum(["general", "full"]).default("general"),
      visibility: setup ? audience : z.undefined(),
    })
    .safeParse({
      message_audience: form.get("message_audience"),
      preview: form.get("preview") ?? undefined,
      visibility: setup ? form.get("visibility") : undefined,
    });
  if (!read.success) return "Choose an option for each part.";
  const { visibility, preview, message_audience } = read.data;
  const { error } = await v.supabase
    .from("member_settings")
    .update({ ...kinds, message_audience, email_updates: on("email_updates"), ...(setup ? {} : { preview }) })
    .eq("member_id", v.id);
  if (error) return friendly(error);
  if (visibility) {
    const { error } = await v.supabase.from("profiles").update({ visibility }).eq("member_id", v.id);
    if (error) return friendly(error);
  }
}
