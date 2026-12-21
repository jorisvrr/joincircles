import type { ReactNode } from "react";
import { Avatar } from "./avatar";
import { Icon, type IconName } from "./icons";
import { PostMenu, Reactions } from "./interactive";

export function Head({
  title,
  eyebrow,
  actions,
  back,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <>
      {back && (
        <a className="back" href={back.href}>
          <Icon name="back" />
          {back.label}
        </a>
      )}
      <header className="head">
        <div className="titles">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="large-title">{title}</h1>
        </div>
        {actions && <div className="head-actions">{actions}</div>}
      </header>
    </>
  );
}

export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Body text with @handles linked to profiles (an @ inside an email address isn't a mention). */
export function Rich({ text, known }: { text: string; known: Set<string> }) {
  const parts: ReactNode[] = [];
  const pattern = /(^|[^a-z0-9_.@])@([a-z0-9_][a-z0-9_.]{0,29})/gi;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const handle = m[2].replace(/\.+$/, "").toLowerCase();
    if (!known.has(handle)) continue;
    const start = m.index! + m[1].length;
    parts.push(text.slice(last, start));
    parts.push(
      <a key={start} className="mention" href={"/app/people/" + handle}>
        @{handle}
      </a>,
    );
    last = start + 1 + handle.length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export type PostView = {
  id: string;
  body: string;
  audience: string;
  created_at: string;
  edited_at: string | null;
  author: string;
  media?: string;
  authorName: string;
  authorHandle: string | null;
  authorHeadline: string;
  authorAvatar?: string;
  myReaction: string | null;
  reactedBy?: string[];
  comments?: number;
  gathering?: { id: string; title: string } | null;
};

export function PostCard({ post, me, known, when, link = true }: { post: PostView; me: string; known: Set<string>; when: string; link?: boolean }) {
  const own = post.author === me;
  return (
    <article className="post" aria-label={"Post by " + post.authorName}>
      <header>
        <a href={post.authorHandle ? "/app/people/" + post.authorHandle : "#"} aria-label={post.authorName}>
          <Avatar name={post.authorName} src={post.authorAvatar} size={40} />
        </a>
        <div className="grow">
          <a className="name" href={post.authorHandle ? "/app/people/" + post.authorHandle : "#"} style={{ fontWeight: 600 }}>
            {post.authorName}
          </a>
          <div className="footnote">
            {[post.authorHeadline, when, post.audience === "connections" ? "Connections" : null, post.edited_at ? "Edited" : null]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <PostMenu id={post.id} body={post.body} own={own} author={post.author} />
      </header>
      <p className="body">
        <Rich text={post.body} known={known} />
      </p>
      {post.gathering && (
        <a className="row card" style={{ marginTop: 12, background: "var(--raised)" }} href={"/app/gatherings/" + post.gathering.id}>
          <Icon name="calendar" />
          <span className="grow serif" style={{ fontSize: 19 }}>{post.gathering.title}</span>
          <span className="chev"><Icon name="chevron" /></span>
        </a>
      )}
      {post.media && (
        <div className="media">
          <img src={post.media} alt="" loading="lazy" decoding="async" />
        </div>
      )}
      <footer style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        {own ? (
          <span className="footnote">
            {post.reactedBy?.length ? "Appreciated by " + post.reactedBy.join(", ") : "Only you see reactions to your posts."}
          </span>
        ) : (
          <Reactions post={post.id} mine={post.myReaction} />
        )}
        {link && (
          <a className="link" href={"/app/posts/" + post.id} style={{ fontSize: 15 }}>
            {post.comments ? "Replies" : "Reply"}
          </a>
        )}
      </footer>
    </article>
  );
}

export function PersonRow({
  href,
  name,
  sub,
  avatar,
  meta,
}: {
  href: string;
  name: string;
  sub?: string;
  avatar?: string;
  meta?: ReactNode;
}) {
  return (
    <a className="row" href={href}>
      <Avatar name={name} src={avatar} size={44} />
      <span className="grow">
        <span className="name" style={{ display: "block" }}>{name}</span>
        {sub && <span className="sub" style={{ display: "block" }}>{sub}</span>}
      </span>
      {meta}
      <span className="chev"><Icon name="chevron" /></span>
    </a>
  );
}
