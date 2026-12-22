"use server";
// Member actions. Each one runs as the signed-in member through their own Supabase client, so the
// database's row-level security and functions decide what is allowed; these only shape input.
import { changed, go } from "@/lib/server/fresh";
import { refresh } from "next/cache";
import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { requireMember, viewer, type Viewer } from "@/lib/server/viewer";
import { friendly } from "@/lib/server/errors";
import { deliver, deliverMessage } from "@/lib/server/push";
import { updateNotifications } from "@/lib/server/preferences";
import {
  affiliateSchema,
  audiences,
  conciergeCategories,
  gatheringCategories,
  gatheringVisibility,
  handleProblem,
  normaliseHandle,
  planKinds,
  planStatus,
  feedbackKinds,
  reactions,
  readLinks,
  readPart,
  reportReasons,
} from "@/lib/platform";
import { fromLocal } from "@/lib/time";
import type { FormState } from "./auth";

type Result = { error?: string } | void;
const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const uuid = z.uuid();
const push = (...members: (string | null | undefined)[]) => {
  const ids = members.filter((m): m is string => !!m);
  if (ids.length) after(() => deliver(ids).catch(() => {}));
};

async function as<T>(fn: (v: Viewer) => PromiseLike<{ data: T; error: { code?: string; message?: string } | null }>) {
  const v = await requireMember();
  const { data, error } = await fn(v);
  return { v, data, error: friendly(error) };
}

/**
 * For the small, frequent actions (reading, reacting, saving): the member's own token and nothing
 * else. Row-level security and the database functions decide, exactly as for a full page, without
 * loading the whole member first.
 */
async function quick() {
  if (!platform()) return null;
  const supabase = await memberClient();
  // One small read of the member's own row (row-level security): a paused or ended membership,
  // whose access token may live on for up to an hour, can change nothing here.
  const { data } = await supabase.from("members").select("status").maybeSingle();
  return data?.status === "active" ? supabase : null;
}
const unavailable = "This isn't available right now.";

// Profile, privacy and settings ---------------------------------------------------------------------

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember();
  const profile = {};
  for (const part of ["name", "extras", "place", "work", "about", "interests"] as const) {
    const read = readPart(part, form);
    if (!read.success) return { error: read.error.issues[0].message };
    Object.assign(profile, read.data);
  }
  const handle = normaliseHandle(field(form, "handle"));
  const problem = handleProblem(handle);
  if (problem) return { error: problem };
  const read = readLinks(form);
  if ("error" in read) return { error: read.error };
  const { error } = await v.supabase
    .from("profiles")
    .update({ ...profile, handle, links: read.links })
    .eq("member_id", v.id);
  if (error) return { error: error.code === "23505" ? "That username is already taken. Try another." : friendly(error) };
  changed();
  return { ok: "Saved." };
}

const audience = z.enum(Object.keys(audiences) as [keyof typeof audiences]);
export async function updatePrivacy(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      visibility: audience,
      show_currently: audience,
      show_communities: audience,
      show_interests: audience,
      show_open_to: audience,
      show_gatherings: audience,
      show_links: audience,
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose an audience for each part." };
  const { error } = await as((v) => v.supabase.from("profiles").update(parsed.data).eq("member_id", v.id));
  if (error) return { error };
  refresh();
  return { ok: "Saved." };
}

export async function saveAffiliate(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember();
  if (v.member.designation !== "affiliate") return { error: "Only Circles Affiliates have this section." };
  const parsed = affiliateSchema.safeParse({
    organisation: field(form, "organisation"),
    services: field(form, "services"),
    expertise: field(form, "expertise"),
    places: field(form, "places"),
    website: field(form, "website"),
    offer: field(form, "offer"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // The database decides again: only an affiliate may write their own row.
  const row = parsed.data;
  const { data: had } = await v.supabase.from("affiliate_profiles").select("member_id").eq("member_id", v.id).maybeSingle();
  const { error } = had
    ? await v.supabase.from("affiliate_profiles").update(row).eq("member_id", v.id)
    : await v.supabase.from("affiliate_profiles").insert(row);
  if (error) return { error: friendly(error) };
  refresh();
  return { ok: "Saved." };
}

export async function updateSettings(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember();
  const error = await updateNotifications(v, form);
  if (error) return { error };
  refresh();
  return { ok: "Saved." };
}

const photoPath = /^[0-9a-f-]{36}\/[a-z0-9-]{8,64}\.(jpg|webp|png)$/;
export async function setAvatar(path: string | null): Promise<Result> {
  if (path !== null && !photoPath.test(path)) return { error: "That photo couldn't be used." };
  /* Also while setting up a profile; the database decides whether this member may. */
  const v = await viewer();
  if (!v || (path && !path.startsWith(v.id + "/"))) return { error: "That photo couldn't be used." };
  const previous = v.profile.avatar_path;
  const { error } = await v.supabase.from("profiles").update({ avatar_path: path }).eq("member_id", v.id);
  if (error) return { error: friendly(error) };
  if (previous && previous !== path) await v.supabase.storage.from("avatars").remove([previous]);
  changed();
}

// Posts, comments, reactions --------------------------------------------------------------------------

export async function createPost(_: FormState, form: FormData): Promise<FormState> {
  const body = field(form, "body");
  if (!body) return { error: "Write something first." };
  if (body.length > 2000) return { error: "At most 2,000 characters." };
  const media = form.getAll("media").map(String).filter(Boolean);
  if (media.length > 6) return { error: "At most six photos." };
  if (media.some((path) => !photoPath.test(path))) return { error: "That photo couldn't be used." };
  const gathering = field(form, "gathering_id") || null;
  if (gathering && !uuid.safeParse(gathering).success) return { error: "That gathering isn't available." };
  const { v, error } = await as((v) =>
    v.supabase.from("posts").insert({
      body,
      audience: form.get("audience") === "connections" ? "connections" : "members",
      media,
      gathering_id: gathering,
    }),
  );
  if (error) return { error };
  push(...(await mentionedMembers(v, body)));
  changed();
  return { ok: "Shared." };
}

async function mentionedMembers(v: Viewer, body: string) {
  const handles = [...body.toLowerCase().matchAll(/(^|[^a-z0-9_.@])@([a-z0-9_][a-z0-9_.]{0,29})/g)].map((m) =>
    m[2].replace(/\.+$/, ""),
  );
  if (!handles.length) return [];
  const { data } = await v.supabase.from("people").select("id").in("handle", handles);
  return (data ?? []).map((p) => p.id);
}

export async function editPost(id: string, body: string): Promise<Result> {
  if (!uuid.safeParse(id).success || !body.trim() || body.length > 2000) return { error: "Write something first." };
  const { error } = await as((v) => v.supabase.from("posts").update({ body: body.trim() }).eq("id", id).eq("author", v.id));
  if (error) return { error };
  changed();
}

export async function deletePost(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return;
  const { v, data, error } = await as((v) =>
    v.supabase.from("posts").delete().eq("id", id).eq("author", v.id).select("media"),
  );
  if (error) return { error };
  const media = data?.[0]?.media ?? [];
  if (media.length) await v.supabase.storage.from("media").remove(media);
  changed();
}

/** Keeps a post for later. Only this member ever sees what they saved. */
export async function savePost(post: string, keep: boolean): Promise<Result> {
  if (!uuid.safeParse(post).success) return;
  const supabase = await quick();
  if (!supabase) return { error: unavailable };
  // Only one's own saves are visible or deletable (row-level security), so no member id is needed.
  const { error } = keep
    ? await supabase.from("saved_posts").upsert({ post_id: post }, { onConflict: "member_id,post_id", ignoreDuplicates: true })
    : await supabase.from("saved_posts").delete().eq("post_id", post);
  if (error) return { error: friendly(error) };
}

export async function addComment(_: FormState, form: FormData): Promise<FormState> {
  const post = field(form, "post_id");
  const body = field(form, "body");
  if (!uuid.safeParse(post).success) return { error: "That post isn't available." };
  if (!body || body.length > 1000) return { error: "Write a reply of up to 1,000 characters." };
  const parent = field(form, "parent_id") || null;
  if (parent && !uuid.safeParse(parent).success) return { error: "That reply isn't available." };
  const { v, error } = await as((v) => v.supabase.from("comments").insert({ post_id: post, body, parent_id: parent }));
  if (error) return { error };
  const [{ data: p }, { data: c }] = await Promise.all([
    v.supabase.from("posts").select("author").eq("id", post).maybeSingle(),
    parent ? v.supabase.from("comments").select("author").eq("id", parent).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  push(p?.author, c?.author, ...(await mentionedMembers(v, body)));
  refresh();
  return { ok: "Replied." };
}

export async function editComment(id: string, body: string): Promise<Result> {
  if (!uuid.safeParse(id).success || !body.trim() || body.length > 1000) return { error: "Write a reply of up to 1,000 characters." };
  const { error } = await as((v) => v.supabase.from("comments").update({ body: body.trim() }).eq("id", id).eq("author", v.id));
  if (error) return { error };
  refresh();
}

export async function deleteComment(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return;
  const { error } = await as((v) => v.supabase.from("comments").delete().eq("id", id));
  if (error) return { error };
  refresh();
}

export async function react(post: string, emoji: string | null): Promise<Result> {
  if (!uuid.safeParse(post).success) return;
  if (emoji !== null && !(reactions as readonly string[]).includes(emoji)) return;
  const supabase = await quick();
  if (!supabase) return { error: unavailable };
  // The button already shows the change; the server only has to keep it. Own rows only, by policy.
  const { error: gone } = await supabase.from("post_reactions").delete().eq("post_id", post);
  if (gone) return { error: friendly(gone) };
  if (emoji === null) return;
  const { error } = await supabase.from("post_reactions").insert({ post_id: post, emoji });
  if (error) return { error: friendly(error) };
}

// Connections, blocks, reports --------------------------------------------------------------------

export async function connect(target: string, note = ""): Promise<Result> {
  if (!uuid.safeParse(target).success) return;
  const { error } = await as((v) => v.supabase.rpc("request_connection", { target, message: note.slice(0, 300) }));
  if (error) return { error };
  push(target);
  changed();
}

export async function answerConnection(requester: string, accept: boolean): Promise<Result> {
  if (!uuid.safeParse(requester).success) return;
  const { error } = await as((v) => v.supabase.rpc("respond_connection", { requester_id: requester, accept }));
  if (error) return { error };
  if (accept) push(requester);
  changed();
}

export async function disconnect(other: string): Promise<Result> {
  if (!uuid.safeParse(other).success) return;
  const { error } = await as((v) => v.supabase.rpc("remove_connection", { other }));
  if (error) return { error };
  changed();
}

export async function block(target: string): Promise<Result> {
  if (!uuid.safeParse(target).success) return;
  const { error } = await as((v) => v.supabase.rpc("block_member", { target }));
  if (error) return { error };
  go("/app/network?blocked=1");
}

export async function unblock(target: string): Promise<Result> {
  if (!uuid.safeParse(target).success) return;
  const { error } = await as((v) => v.supabase.rpc("unblock_member", { target }));
  if (error) return { error };
  changed();
}

export async function report(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      kind: z.enum(["member", "post", "comment", "message", "gathering"]),
      target: uuid,
      reason: z.enum(Object.keys(reportReasons) as [keyof typeof reportReasons]),
      note: z.string().trim().max(1000),
    })
    .safeParse({ kind: field(form, "kind"), target: field(form, "target"), reason: field(form, "reason"), note: field(form, "note") });
  if (!parsed.success) return { error: "Choose a reason." };
  const { error } = await as((v) => v.supabase.rpc("report", parsed.data));
  if (error) return { error };
  if (form.get("block") === "on" && uuid.safeParse(field(form, "subject")).success) {
    const v = await requireMember();
    await v.supabase.rpc("block_member", { target: field(form, "subject") });
  }
  return { ok: "Thank you. Circles will review this. The member isn't told who reported them." };
}

// Messaging ---------------------------------------------------------------------------------------

export type SentMessage = { id: string; created_at: string; body: string; media_path: string | null; client_id: string; conversation_id: string };

export async function startConversation(_: FormState, form: FormData): Promise<FormState> {
  const target = field(form, "target");
  const body = field(form, "body");
  if (!uuid.safeParse(target).success) return { error: "That member isn't available." };
  if (!body || body.length > 4000) return { error: "Write a message of up to 4,000 characters." };
  const { v, data, error } = await as((v) =>
    v.supabase.rpc("start_conversation", { target, body, client: crypto.randomUUID() }),
  );
  if (error) return { error };
  await afterMessage(v, data as string);
  go("/app/messages/" + data);
}

async function afterMessage(v: Viewer, conversation: string) {
  const { data: other } = await v.supabase
    .from("conversation_members")
    .select("member_id, state, muted")
    .eq("conversation_id", conversation)
    .neq("member_id", v.id)
    .maybeSingle();
  if (!other || other.muted) return;
  if (other.state === "active") after(() => deliverMessage(other.member_id, v.profile.full_name, conversation).catch(() => {}));
  else push(other.member_id);
}

export async function sendMessage(
  conversation: string,
  body: string,
  client: string,
  photo: string | null = null,
): Promise<{ error?: string; message?: SentMessage }> {
  if (!uuid.safeParse(conversation).success || !uuid.safeParse(client).success) return { error: "That conversation isn't available." };
  const text = body.trim();
  if ((!text && !photo) || text.length > 4000) return { error: "Messages can be up to 4,000 characters." };
  if (photo && !photoPath.test(photo)) return { error: "That photo couldn't be used." };
  const { v, data, error } = await as((v) =>
    v.supabase.rpc("send_message", { conversation, body: text, client, ...(photo ? { media: photo } : {}) }),
  );
  if (error) return { error };
  await afterMessage(v, conversation);
  return { message: data as unknown as SentMessage };
}

export async function answerRequest(conversation: string, accept: boolean): Promise<Result> {
  if (!uuid.safeParse(conversation).success) return;
  const { error } = await as((v) => v.supabase.rpc("respond_request", { conversation, accept }));
  if (error) return { error };
  if (!accept) go("/app/messages");
  changed();
}

export async function editMessage(message: string, body: string): Promise<Result> {
  if (!uuid.safeParse(message).success || !body.trim() || body.length > 4000) return { error: "Messages can be up to 4,000 characters." };
  const { error } = await as((v) => v.supabase.rpc("edit_message", { message, body: body.trim() }));
  return error ? { error } : undefined;
}

export async function deleteMessage(message: string): Promise<Result> {
  if (!uuid.safeParse(message).success) return;
  const v = await requireMember();
  const { data } = await v.supabase.from("messages").select("media_path").eq("id", message).eq("sender", v.id).maybeSingle();
  const { error } = await v.supabase.rpc("delete_message", { message });
  if (error) return { error: friendly(error) };
  if (data?.media_path) await v.supabase.storage.from("chat").remove([data.media_path]);
}

export async function markRead(conversation: string): Promise<void> {
  if (!uuid.safeParse(conversation).success) return;
  // mark_read only ever touches the caller's own, active membership of the conversation.
  await (await quick())?.rpc("mark_read", { conversation });
}

export async function setConversation(conversation: string, change: { muted?: boolean; archived?: boolean }): Promise<Result> {
  if (!uuid.safeParse(conversation).success) return;
  const { error } = await as((v) =>
    v.supabase.from("conversation_members").update(change).eq("conversation_id", conversation).eq("member_id", v.id),
  );
  if (error) return { error };
  refresh();
}

// Gatherings ----------------------------------------------------------------------------------------

const gatheringForm = z
  .object({
    title: z.string().trim().min(1, "Give it a title.").max(100),
    summary: z.string().trim().max(1500),
    category: z.enum(Object.keys(gatheringCategories) as [keyof typeof gatheringCategories]),
    visibility: z.enum(Object.keys(gatheringVisibility) as [keyof typeof gatheringVisibility]),
    approval: z.enum(["ask", "direct"]),
    starts_at: z.iso.datetime({ message: "Choose a date and time." }),
    hours: z.coerce.number().min(0.5).max(72),
    capacity: z.coerce.number().int().min(1, "At least one place.").max(500),
    area: z.string().trim().max(120),
    place: z.string().trim().max(300),
    arrangements: z.string().trim().max(1000),
    communities: z.array(z.string()).max(6),
  })
  .refine((g) => g.visibility !== "communities" || g.communities.length > 0, "Choose at least one community.");

function readGathering(form: FormData) {
  return gatheringForm.safeParse({
    title: field(form, "title"),
    summary: field(form, "summary"),
    category: field(form, "category"),
    visibility: field(form, "visibility"),
    approval: field(form, "approval") || "ask",
    starts_at: fromLocal(field(form, "starts_at"))?.toISOString() ?? "",
    hours: field(form, "hours") || "3",
    capacity: field(form, "capacity") || "8",
    area: field(form, "area"),
    place: field(form, "place"),
    arrangements: field(form, "arrangements"),
    communities: form.getAll("communities").map(String),
  });
}

export async function createGathering(_: FormState, form: FormData): Promise<FormState> {
  const parsed = readGathering(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const g = parsed.data;
  const start = new Date(g.starts_at);
  if (start.getTime() < Date.now()) return { error: "Choose a time in the future." };
  const v = await requireMember();
  const { data, error } = await v.supabase
    .from("gatherings")
    .insert({
      title: g.title,
      summary: g.summary,
      category: g.category,
      visibility: g.visibility,
      approval: g.approval,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + g.hours * 3600_000).toISOString(),
      capacity: g.capacity,
      area: g.area,
      communities: g.visibility === "communities" ? g.communities : [],
    })
    .select("id")
    .single();
  if (error) return { error: friendly(error) };
  if (g.place || g.arrangements)
    await v.supabase.from("gathering_details").update({ place: g.place, arrangements: g.arrangements }).eq("gathering_id", data.id);
  go("/app/gatherings/" + data.id + "?created=1");
}

export async function updateGathering(_: FormState, form: FormData): Promise<FormState> {
  const id = field(form, "id");
  if (!uuid.safeParse(id).success) return { error: "That gathering isn't available." };
  const parsed = readGathering(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const g = parsed.data;
  const start = new Date(g.starts_at);
  const v = await requireMember();
  const { error } = await v.supabase
    .from("gatherings")
    .update({
      title: g.title,
      summary: g.summary,
      category: g.category,
      visibility: g.visibility,
      approval: g.approval,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + g.hours * 3600_000).toISOString(),
      capacity: g.capacity,
      area: g.area,
      communities: g.visibility === "communities" ? g.communities : [],
    })
    .eq("id", id)
    .eq("host", v.id);
  if (error) return { error: friendly(error) };
  await v.supabase.from("gathering_details").update({ place: g.place, arrangements: g.arrangements }).eq("gathering_id", id);
  const { data: guests } = await v.supabase.from("gathering_guests").select("member_id").eq("gathering_id", id);
  push(...(guests ?? []).map((x) => x.member_id));
  go("/app/gatherings/" + id + "?saved=1");
}

export async function invite(gathering: string, members: string[]): Promise<{ error?: string; invited?: number }> {
  if (!uuid.safeParse(gathering).success || members.some((m) => !uuid.safeParse(m).success)) return { error: "Choose members to invite." };
  const { data, error } = await as((v) => v.supabase.rpc("invite_to_gathering", { gathering, guests: members }));
  if (error) return { error };
  push(...members);
  changed();
  return { invited: data as number };
}

export async function joinGathering(gathering: string, note = ""): Promise<Result> {
  if (!uuid.safeParse(gathering).success) return;
  const { v, error } = await as((v) => v.supabase.rpc("join_gathering", { gathering, note: note.slice(0, 300) }));
  if (error) return { error };
  const { data: g } = await v.supabase.from("gatherings").select("host").eq("id", gathering).maybeSingle();
  push(g?.host);
  changed();
}

export async function leaveGathering(gathering: string): Promise<Result> {
  if (!uuid.safeParse(gathering).success) return;
  const { error } = await as((v) => v.supabase.rpc("decline_gathering", { gathering }));
  if (error) return { error };
  changed();
}

export async function answerJoin(gathering: string, guest: string, accept: boolean): Promise<Result> {
  if (!uuid.safeParse(gathering).success || !uuid.safeParse(guest).success) return;
  const { error } = await as((v) => v.supabase.rpc("answer_join_request", { gathering, guest, accept }));
  if (error) return { error };
  if (accept) push(guest);
  changed();
}

export async function removeGuest(gathering: string, guest: string): Promise<Result> {
  if (!uuid.safeParse(gathering).success || !uuid.safeParse(guest).success) return;
  const { error } = await as((v) => v.supabase.rpc("remove_guest", { gathering, guest }));
  if (error) return { error };
  changed();
}

export async function cancelGathering(_: FormState, form: FormData): Promise<FormState> {
  const gathering = field(form, "id");
  if (!uuid.safeParse(gathering).success) return { error: "That gathering isn't available." };
  const { v, error } = await as((v) => v.supabase.rpc("cancel_gathering", { gathering, note: field(form, "note").slice(0, 500) }));
  if (error) return { error };
  const { data: guests } = await v.supabase.from("gathering_guests").select("member_id").eq("gathering_id", gathering);
  push(...(guests ?? []).map((x) => x.member_id));
  go("/app/gatherings/" + gathering);
}

// Concierge ----------------------------------------------------------------------------------------

export async function createConciergeRequest(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      category: z.enum(Object.keys(conciergeCategories) as [keyof typeof conciergeCategories]),
      title: z.string().trim().min(1, "Say briefly what you'd like.").max(120),
      details: z.string().trim().max(2000),
      city: z.string().trim().max(80),
      preferred_date: z.union([z.literal(""), z.iso.date()]),
      preferred_time: z.string().trim().max(60),
      party_size: z.union([z.literal(""), z.coerce.number().int().min(1).max(50)]),
    })
    .safeParse({
      category: field(form, "category"),
      title: field(form, "title"),
      details: field(form, "details"),
      city: field(form, "city"),
      preferred_date: field(form, "preferred_date"),
      preferred_time: field(form, "preferred_time"),
      party_size: field(form, "party_size"),
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const r = parsed.data;
  const v = await requireMember();
  const { data, error } = await v.supabase
    .from("concierge_requests")
    .insert({
      ...r,
      preferred_date: r.preferred_date || null,
      party_size: r.party_size === "" ? null : r.party_size,
    })
    .select("id")
    .single();
  if (error) return { error: friendly(error) };
  go("/app/concierge/" + data.id + "?sent=1");
}

export async function conciergeReply(_: FormState, form: FormData): Promise<FormState> {
  const request = field(form, "request");
  const body = field(form, "body");
  if (!uuid.safeParse(request).success) return { error: "That request isn't available." };
  if (!body || body.length > 4000) return { error: "Write a message of up to 4,000 characters." };
  const { error } = await as((v) => v.supabase.rpc("concierge_reply", { request, body }));
  if (error) return { error };
  changed();
  return { ok: "Sent to the concierge team." };
}

export async function cancelConcierge(request: string): Promise<Result> {
  if (!uuid.safeParse(request).success) return;
  const { error } = await as((v) => v.supabase.rpc("cancel_concierge_request", { request }));
  if (error) return { error };
  changed();
}

export async function answerProposal(proposal: string, accept: boolean): Promise<Result> {
  if (!uuid.safeParse(proposal).success) return;
  const { error } = await as((v) => v.supabase.rpc("respond_proposal", { proposal, accept }));
  if (error) return { error };
  changed();
}

// Plans ----------------------------------------------------------------------------------------------

export async function createPlan(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      kind: z.enum(Object.keys(planKinds) as [keyof typeof planKinds]),
      title: z.string().trim().min(1, "Give it a title.").max(120),
      details: z.string().trim().max(2000),
      location: z.string().trim().max(200),
      starts_at: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)]),
      status: z.enum(Object.keys(planStatus) as [keyof typeof planStatus]),
    })
    .safeParse({
      kind: field(form, "kind"),
      title: field(form, "title"),
      details: field(form, "details"),
      location: field(form, "location"),
      starts_at: field(form, "starts_at"),
      status: field(form, "status") || "saved",
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const { error } = await as((v) =>
    v.supabase.from("plans").insert({
      ...p,
      starts_at: fromLocal(p.starts_at)?.toISOString() ?? null,
    }),
  );
  if (error) return { error };
  go("/app/plans?added=1");
}

export async function deletePlan(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return;
  const { error } = await as((v) => v.supabase.from("plans").delete().eq("id", id).is("concierge_request_id", null));
  if (error) return { error };
  changed();
}

// Notifications and push --------------------------------------------------------------------------

export async function readAllNotifications(): Promise<Result> {
  const { error } = await as((v) => v.supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null));
  if (error) return { error };
  refresh();
}

export async function openNotification(id: string, link: string) {
  if (!uuid.safeParse(id).success || !/^\/app\/[a-z0-9/_@.-]*$/.test(link)) go("/app/notifications");
  const v = await requireMember();
  await v.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  go(link);
}

export async function deleteNotification(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return;
  const { error } = await as((v) => v.supabase.from("notifications").delete().eq("id", id));
  if (error) return { error };
  refresh();
}

/** Only the browsers' own push services: the server must never be asked to POST anywhere else. */
const pushServices = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const subscription = z.object({
  endpoint: z.url().regex(pushServices).max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});
export async function savePush(input: unknown): Promise<Result> {
  const parsed = subscription.safeParse(input);
  if (!parsed.success) return { error: "This browser's subscription couldn't be saved." };
  const v = await requireMember();
  await v.supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await v.supabase
    .from("push_subscriptions")
    .insert({ endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth });
  if (error) return { error: friendly(error) };
  await v.supabase.from("member_settings").update({ push: true }).eq("member_id", v.id);
  refresh();
}

export async function stopPush(endpoint: string | null): Promise<Result> {
  const v = await requireMember();
  if (endpoint) await v.supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  else await v.supabase.from("push_subscriptions").delete().eq("member_id", v.id);
  await v.supabase.from("member_settings").update({ push: false }).eq("member_id", v.id);
  refresh();
}

// Feedback -----------------------------------------------------------------------------------------

/** What the browser says about itself, cut down to a kind of device and a browser's name and version. */
function described(agent: string) {
  const device = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? (/Mobile/.test(agent) ? "Android phone" : "Android tablet")
    : /Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "Other";
  const found = [[/Instagram ([\d.]+)/, "Instagram"], [/Edg\/(\d+)/, "Edge"], [/(?:Firefox|FxiOS)\/(\d+)/, "Firefox"], [/(?:Chrome|CriOS)\/(\d+)/, "Chrome"], [/Version\/([\d.]+).*Safari/, "Safari"]] as const;
  for (const [pattern, name] of found) {
    const m = agent.match(pattern);
    if (m) return { device, browser: `${name} ${m[1]}`.slice(0, 60) };
  }
  return { device, browser: "Other" };
}

export async function sendFeedback(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember("/app/account/feedback");
  const read = z
    .object({
      kind: z.enum(Object.keys(feedbackKinds) as [keyof typeof feedbackKinds]),
      body: z.string().trim().min(1, "Write something first.").max(4000, "At most 4,000 characters."),
      rating: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1).max(5)]),
      screen: z.string().max(100),
      screenshots: z.array(z.string().regex(photoPath)).max(3, "At most three screenshots."),
    })
    .safeParse({
      kind: field(form, "kind"),
      body: field(form, "body"),
      rating: field(form, "rating"),
      screen: field(form, "screen"),
      screenshots: form.getAll("screenshot").map(String).filter(Boolean),
    });
  if (!read.success) return { error: read.error.issues[0].message };
  const { screen, ...rest } = read.data;
  const { error } = await v.supabase.from("feedback").insert({
    ...rest,
    /* Which screen, never which person, post or conversation. */
    screen: screenName(screen),
    ...described((await headers()).get("user-agent") ?? ""),
    version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7),
  });
  if (error) return { error: friendly(error) };
  return { ok: "Thank you. We read everything." };
}
function screenName(path: string) {
  const [, app, area = "", detail] = path.split("?")[0].split("/");
  if (app !== "app" || !/^[a-z-]{0,30}$/.test(area)) return "";
  const known = ["new", "edit", "profile", "privacy", "settings", "blocked", "install", "password", "delete", "feedback"];
  return "/app" + (area && "/" + area) + (detail ? (known.includes(detail) ? "/" + detail : "/:id") : "");
}

/** A few questions after some time in Circles, if staff have switched them on. Every answer is optional. */
export async function sendSurvey(_: FormState, form: FormData): Promise<FormState> {
  const v = await requireMember("/app/account/feedback");
  const answers: Record<string, string> = {};
  for (const key of ["best", "missing", "recommend"]) {
    const value = field(form, key).slice(0, 600);
    if (value) answers[key] = value;
  }
  const rating = z.coerce.number().int().min(1).max(5).safeParse(form.get("rating"));
  if (!rating.success && !Object.keys(answers).length) return { error: "Answer at least one question." };
  const { error } = await v.supabase.from("feedback").insert({
    kind: "survey", answers, rating: rating.success ? rating.data : null,
    ...described((await headers()).get("user-agent") ?? ""), version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7),
  });
  if (error) return { error: friendly(error) };
  return { ok: "Thank you. That helps." };
}
