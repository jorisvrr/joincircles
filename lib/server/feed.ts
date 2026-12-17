import "server-only";
import type { PostView } from "@/components/app/blocks";
import { displayName, people, signed } from "./data";
import type { Viewer } from "./viewer";

/** Posts the member may read (row-level security decides), newest first, ready to render. */
export async function feed(v: Viewer, opts: { author?: string; id?: string; before?: string; limit?: number } = {}) {
  let query = v.supabase
    .from("posts")
    .select("id, body, audience, created_at, edited_at, author, media_path, gathering_id")
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 20);
  if (opts.author) query = query.eq("author", opts.author);
  if (opts.id) query = query.eq("id", opts.id);
  if (opts.before) query = query.lt("created_at", opts.before);
  const { data: posts, error } = await query;
  if (error) throw new Error("Posts unavailable");
  if (!posts.length) return { posts: [] as PostView[], known: new Set<string>() };
  const ids = posts.map((p) => p.id);
  const own = posts.filter((p) => p.author === v.id).map((p) => p.id);
  const gatheringIds = posts.map((p) => p.gathering_id).filter((g): g is string => !!g);
  const [authors, media, mine, reacted, comments, gatherings] = await Promise.all([
    people(v, posts.map((p) => p.author)),
    signed(v, "media", posts.map((p) => p.media_path)),
    v.supabase.from("post_reactions").select("post_id, emoji").eq("member_id", v.id).in("post_id", ids),
    own.length
      ? v.supabase.from("post_reactions").select("post_id, member_id").in("post_id", own).neq("member_id", v.id)
      : Promise.resolve({ data: [] as { post_id: string; member_id: string }[] }),
    v.supabase.from("comments").select("post_id").in("post_id", ids),
    gatheringIds.length
      ? v.supabase.from("gatherings").select("id, title").in("id", gatheringIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);
  const reactors = await people(v, (reacted.data ?? []).map((r) => r.member_id));
  const handles = [...new Set(posts.flatMap((p) => [...p.body.toLowerCase().matchAll(/@([a-z0-9_][a-z0-9_.]{0,29})/g)].map((m) => m[1].replace(/\.+$/, ""))))];
  const { data: mentioned } = handles.length
    ? await v.supabase.from("people").select("handle").in("handle", handles)
    : { data: [] as { handle: string | null }[] };
  const known = new Set((mentioned ?? []).map((m) => m.handle!).filter(Boolean));
  const myReaction = new Map((mine.data ?? []).map((r) => [r.post_id, r.emoji]));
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
      media: (p.media_path && media.get(p.media_path)) || undefined,
      authorName: displayName(a),
      authorHandle: a.handle,
      authorHeadline: a.headline ?? "",
      authorAvatar: a.avatar ?? undefined,
      myReaction: myReaction.get(p.id) ?? null,
      reactedBy: (reacted.data ?? []).filter((r) => r.post_id === p.id).map((r) => displayName(reactors.get(r.member_id))),
      comments: commentCount.get(p.id) ?? 0,
      gathering: p.gathering_id && gatheringTitle.has(p.gathering_id) ? { id: p.gathering_id, title: gatheringTitle.get(p.gathering_id)! } : null,
    });
  }
  return { posts: result, known };
}

/** Gatherings ahead that this member hosts, attends or is invited to, plus ones they may discover. */
export async function upcomingGatherings(v: Viewer, limit = 20) {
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
