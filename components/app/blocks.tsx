import type { ReactNode } from "react";
import { Avatar } from "./avatar";
import { Icon, type IconName } from "./icons";
import { PostMenu, Reactions, SaveButton } from "./interactive";
import { Photos } from "./photos";

export function Head({
  title,
  eyebrow,
  actions,
  back,
}: {
  title: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  /** `top`: the page is in the side bar itself, so on a wide screen the way back is already there. */
  back?: { href: string; label: string; top?: boolean };
}) {
  return (
    <>
      {back && (
        <a className={back.top ? "back top" : "back"} href={back.href}>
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
  media: string[];
  authorName: string;
  authorHandle: string | null;
  authorHeadline: string;
  authorAvatar?: string;
  founder: boolean;
  saved: boolean;
  myReaction: string | null;
  reactedBy?: string[];
  comments?: number;
  gathering?: { id: string; title: string } | null;
};

export type CommentView = {
  id: string;
  parent: string | null;
  author: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  authorName: string;
  authorHandle: string | null;
  authorAvatar?: string;
  replies: CommentView[];
};

/** The founder's mark beside a name. */
export const Founder = () => <span className="founder">Founder</span>;

export function PostCard({ post, me, known, when, link = true }: { post: PostView; me: string; known: Set<string>; when: string; link?: boolean }) {
  const own = post.author === me;
  const profile = post.authorHandle ? "/app/people/" + post.authorHandle : undefined;
  return (
    <article className="post" aria-label={"Post by " + post.authorName}>
      <header>
        <a href={profile} tabIndex={-1} aria-hidden="true">
          <Avatar name={post.authorName} src={post.authorAvatar} size={40} />
        </a>
        <div className="grow">
          <a className="name" href={profile}>
            {post.authorName}
          </a>
          {post.founder && <Founder />}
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
      <Photos sources={post.media} by={post.authorName} />
      {post.gathering && (
        <a className="row card attached" href={"/app/gatherings/" + post.gathering.id}>
          <Icon name="calendar" />
          <span className="grow serif">{post.gathering.title}</span>
          <span className="chev"><Icon name="chevron" /></span>
        </a>
      )}
      <footer>
        {own ? (
          <span className="footnote grow">
            {post.reactedBy?.length ? "Appreciated by " + post.reactedBy.join(", ") : "Only you see reactions to your posts."}
          </span>
        ) : (
          <Reactions post={post.id} mine={post.myReaction} />
        )}
        <span className="after">
          {link && (
            <a className="link" href={"/app/posts/" + post.id}>
              {post.comments ? "Replies" : "Reply"}
            </a>
          )}
          <SaveButton post={post.id} saved={post.saved} />
        </span>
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
  founder,
}: {
  href: string;
  name: string;
  sub?: string;
  avatar?: string;
  meta?: ReactNode;
  founder?: boolean;
}) {
  return (
    <a className="row" href={href}>
      <Avatar name={name} src={avatar} size={44} />
      <span className="grow">
        <span className="name" style={{ display: "block" }}>{name}{founder && <Founder />}</span>
        {sub && <span className="sub" style={{ display: "block" }}>{sub}</span>}
      </span>
      {meta}
      <span className="chev"><Icon name="chevron" /></span>
    </a>
  );
}

/** Where a feature will be, or was, while staff have it switched off. */
export function Resting({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <div className="page">
      <Head title={title} />
      <Empty icon={icon} title="Resting for a moment" action={<a className="btn" href="/app/today">Back to Today</a>}>
        {children}
      </Empty>
    </div>
  );
}
