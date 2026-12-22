import "server-only";
import type { CommentView, PostView } from "@/components/app/blocks";
import { displayName, people, signed, verifiedOf } from "./data";
import type { Viewer } from "./viewer";

export const scopes = ["all", "connections", "near", "saved"] as const;
export type Scope = (typeof scopes)[number];

const mentions = (texts: string[]) => [
  ...new Set(texts.flatMap((t) => [...t.toLowerCase().matchAll(/@([a-z0-9_][a-z0-9_.]{0,29})/g)].map((m) => m[1].replace(/\.+$/, "")))),
];
/** Which of the names mentioned are members this viewer may see: only those become links. */
async function knownHandles(v: Viewer, texts: string[]) {
  const handles = mentions(texts);
  if (!handles.length) return new Set<string>();
  const { data } = await v.supabase.from("people").select("handle").in("handle", handles);
  return new Set((data ?? []).map((m) => m.handle!).filter(Boolean));
}

/** Posts the member may read (row-level security decides), newest first, ready to render. */
export async function feed(
  v: Viewer,
  opts: { scope?: Scope; author?: string; id?: string; before?: string; limit?: number } = {},
) {
  const limit = opts.limit ?? 20;
  const none = { posts: [] as PostView[], known: new Set<string>(), more: undefined as string | undefined };
  if (!v.settings.feed) return none;
  let query = v.supabase
    .from("posts")
    .select("id, body, audience, created_at, edited_at, author, media, gathering_id")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (opts.author || opts.id) {
    if (opts.author) query = query.eq("author", opts.author);
    if (opts.id) query = query.eq("id", opts.id);
    if (opts.before) query = query.lt("created_at", opts.before);
  } else {
    const { data: ids, error } = await v.supabase.rpc("feed", { scope: opts.scope ?? "all", before: opts.before, most: limit });
    if (error) throw new Error("posts.unavailable");
    if (!ids.length) return none;
    query = query.in("id", ids);
  }
  const { data: posts, error } = await query;
  if (error) throw new Error("posts.unavailable");
  if (!posts.length) return none;
  const ids = posts.map((p) => p.id);
  const own = posts.filter((p) => p.author === v.id).map((p) => p.id);
  const gatheringIds = posts.map((p) => p.gathering_id).filter((g): g is string => !!g);
  const [authors, media, mine, saved, reacted, comments, gatherings, known] = await Promise.all([
    people(v, posts.map((p) => p.author)),
    signed(v, "media", posts.flatMap((p) => p.media)),
    v.supabase.from("post_reactions").select("post_id, emoji").eq("member_id", v.id).in("post_id", ids),
    v.supabase.from("saved_posts").select("post_id").in("post_id", ids),
    own.length
      ? v.supabase.from("post_reactions").select("post_id, member_id").in("post_id", own).neq("member_id", v.id)
      : Promise.resolve({ data: [] as { post_id: string; member_id: string }[] }),
    v.supabase.from("comments").select("post_id").in("post_id", ids),
    gatheringIds.length
      ? v.supabase.from("gatherings").select("id, title").in("id", gatheringIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    knownHandles(v, posts.map((p) => p.body)),
  ]);
  const reactors = await people(v, (reacted.data ?? []).map((r) => r.member_id));
  const myReaction = new Map((mine.data ?? []).map((r) => [r.post_id, r.emoji]));
  const kept = new Set((saved.data ?? []).map((s) => s.post_id));
  const commentCount = new Map<string, number>();
  for (const c of comments.data ?? []) commentCount.set(c.post_id, (commentCount.get(c.post_id) ?? 0) + 1);
  const gatheringTitle = new Map((gatherings.data ?? []).map((g) => [g.id, g.title]));
  const result: PostView[] = [];
  for (const p of posts) {
    const a = authors.get(p.author);
    if (!a) continue; // An author who has hidden their profile from this viewer.
    result.push({
      id: p.id,
      body: p.body,
      audience: p.audience,
      created_at: p.created_at,
      edited_at: p.edited_at,
      author: p.author,
      media: p.media.flatMap((path) => media.get(path) ?? []),
      authorName: displayName(a),
      authorHandle: a.handle,
      authorHeadline: a.headline ?? "",
      authorAvatar: a.avatar ?? undefined,
      designation: a.designation,
      verified: verifiedOf(a),
      saved: kept.has(p.id),
      myReaction: myReaction.get(p.id) ?? null,
      reactedBy: (reacted.data ?? []).filter((r) => r.post_id === p.id).map((r) => displayName(reactors.get(r.member_id))),
      comments: commentCount.get(p.id) ?? 0,
      gathering: p.gathering_id && gatheringTitle.has(p.gathering_id) ? { id: p.gathering_id, title: gatheringTitle.get(p.gathering_id)! } : null,
    });
  }
  return { posts: result, known, more: posts.length === limit ? posts[posts.length - 1].created_at : undefined };
}

/** The conversation under a post: comments oldest first, each with its replies. */
export async function conversation(v: Viewer, post: string) {
  const { data, error } = await v.supabase
    .from("comments")
    .select("id, parent_id, author, body, created_at, edited_at")
    .eq("post_id", post)
    .order("created_at")
    .limit(300);
  if (error) throw new Error("comments.unavailable");
  const [authors, known] = await Promise.all([people(v, data.map((c) => c.author)), knownHandles(v, data.map((c) => c.body))]);
  const views = data.flatMap((c): CommentView[] => {
    const a = authors.get(c.author);
    return a
      ? [{ id: c.id, parent: c.parent_id, author: c.author, body: c.body, created_at: c.created_at, edited_at: c.edited_at,
          authorName: displayName(a), authorHandle: a.handle, authorAvatar: a.avatar ?? undefined,
          designation: a.designation, verified: verifiedOf(a), replies: [] }]
      : [];
  });
  const byId = new Map(views.map((c) => [c.id, c]));
  const threads: CommentView[] = [];
  for (const c of views) {
    /* A reply whose first comment this viewer can't see stands on its own. */
    const parent = c.parent && byId.get(c.parent);
    if (parent) parent.replies.push(c);
    else threads.push(c);
  }
  return { threads, known, total: views.length };
}

/** Gatherings ahead that this member hosts, attends or is invited to, plus ones they may discover. */
export async function upcomingGatherings(v: Viewer, limit = 20) {
  if (!v.settings.gatherings) return [];
  const now = new Date().toISOString();
  const [{ data: gatherings }, { data: mine }] = await Promise.all([
    v.supabase
      .from("gatherings")
      .select("id, title, starts_at, ends_at, area, category, host, status, visibility, approval, capacity")
      .eq("status", "published")
      .gt("ends_at", now)
      .order("starts_at")
      .limit(limit),
    v.supabase.from("gathering_guests").select("gathering_id, state").eq("member_id", v.id),
  ]);
  const state = new Map((mine ?? []).map((g) => [g.gathering_id, g.state]));
  return (gatherings ?? []).map((g) => ({
    ...g,
    mine: g.host === v.id ? "hosting" : (state.get(g.id) ?? null),
  }));
}
