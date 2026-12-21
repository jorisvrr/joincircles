import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostCard, Rich } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { CommentForm, DeleteComment } from "@/components/app/interactive";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { feed } from "@/lib/server/feed";
import { ago, displayName, people } from "@/lib/server/data";

export const metadata: Metadata = { title: "Post" };

export default async function Post({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireMember("/app/posts/" + id);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { posts, known } = await feed(v, { id, limit: 1 });
  const post = posts[0];
  if (!post) notFound();
  const { data: comments } = await v.supabase.from("comments").select("id, author, body, created_at, edited_at").eq("post_id", id).order("created_at").limit(200);
  const authors = await people(v, (comments ?? []).map((c) => c.author));
  const visible = (comments ?? []).filter((c) => authors.has(c.author));
  return (
    <div className="page">
      <a className="back" href="/app/network"><Icon name="back" />Network</a>
      <div style={{ marginTop: 8 }}>
        <PostCard post={post} me={v.id} known={known} when={ago(post.created_at)} link={false} />
      </div>
      <section className="section" aria-label="Replies">
        <ul className="list" style={{ "--inset": "64px" } as React.CSSProperties}>
          {visible.map((c) => {
            const a = authors.get(c.author)!;
            return (
              <li key={c.id}>
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <a href={"/app/people/" + a.handle}><Avatar name={displayName(a)} src={a.avatar} size={36} /></a>
                  <div className="grow">
                    <div className="footnote"><b style={{ color: "var(--label)" }}>{displayName(a)}</b> · {ago(c.created_at)}{c.edited_at ? " · Edited" : ""}</div>
                    <p className="body" style={{ margin: "2px 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><Rich text={c.body} known={known} /></p>
                  </div>
                  {(c.author === v.id || post.author === v.id) && <DeleteComment id={c.id} />}
                </div>
              </li>
            );
          })}
        </ul>
        {!visible.length && <p className="footnote" style={{ textAlign: "center" }}>No replies yet.</p>}
        <CommentForm post={id} />
      </section>
    </div>
  );
}
