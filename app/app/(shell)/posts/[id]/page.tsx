import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Marks, PostCard, Rich, type CommentView } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { CommentForm, CommentTools } from "@/components/app/interactive";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { conversation, feed } from "@/lib/server/feed";
import { ago } from "@/lib/server/data";

export const metadata: Metadata = { title: "Post" };

export default async function Post({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireMember("/app/posts/" + id);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ posts, known }, talk] = await Promise.all([feed(v, { id, limit: 1 }), conversation(v, id)]);
  const post = posts[0];
  if (!post) notFound();
  const reply = (c: CommentView, thread: string) => {
    const profile = "/app/people/" + c.authorHandle;
    return (
      <li key={c.id}>
        <article className="reply" aria-label={"Reply by " + c.authorName}>
          <Link href={profile} tabIndex={-1} aria-hidden="true"><Avatar name={c.authorName} src={c.authorAvatar} size={c.parent ? 30 : 38} /></Link>
          <div>
            <div className="footnote">
              <Link href={profile} style={{ color: "var(--label)", fontWeight: 600, textDecoration: "none" }}>{c.authorName}</Link>
              <Marks designation={c.designation} verified={c.verified} /> · {ago(c.created_at)}
              {c.edited_at ? " · Edited" : ""}
            </div>
            <p className="body"><Rich text={c.body} known={talk.known} /></p>
            <CommentTools
              id={c.id} post={id} thread={thread} body={c.body} author={c.author} name={c.authorName.split(" ")[0]}
              own={c.author === v.id} mayDelete={c.author === v.id || post.author === v.id}
            />
            {c.replies.length > 0 && <ul className="replies">{c.replies.map((r) => reply(r, thread))}</ul>}
          </div>
        </article>
      </li>
    );
  };
  return (
    <div className="page">
      <Link className="back" href="/app/network"><Icon name="back" />Network</Link>
      <div style={{ marginTop: 8 }}>
        <div className="feed solo"><PostCard post={post} me={v.id} known={known} when={ago(post.created_at)} link={false} /></div>
      </div>
      <section className="section" aria-label="Replies">
        <ul className="replies">{talk.threads.map((c) => reply(c, c.id))}</ul>
        {!talk.total && <p className="footnote" style={{ textAlign: "center" }}>No replies yet.</p>}
        <CommentForm post={id} />
      </section>
    </div>
  );
}
