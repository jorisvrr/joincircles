import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "./avatar";
import { Icon, type IconName } from "./icons";
import { PostMenu, Reactions, SaveButton, ShareButton } from "./interactive";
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
        <Link className={back.top ? "back top" : "back"} href={back.href}>
          <Icon name="back" />
          {back.label}
        </Link>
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
      <Link key={start} className="mention" href={"/app/people/" + handle}>
        @{handle}
      </Link>,
    );
    last = start + 1 + handle.length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export type Designation = "founder" | "affiliate" | "member" | string | null | undefined;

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
  designation: Designation;
  verified: boolean;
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
  designation?: Designation;
  verified?: boolean;
  replies: CommentView[];
};

/* A soft eight-lobed seal: Circles' own verification mark. */
const SEAL =
  "M22 12l-.35 1-.84.87-.85.72-.45.75v.98l.1 1.19-.22 1.13-.73.73-1.13.22-1.18-.1-.99.02-.75.45-.72.85-.86.84L12 22l-1.01-.35-.86-.84-.72-.85-.75-.45-.98-.02-1.19.1-1.13-.22-.73-.73-.22-1.13.1-1.19-.02-.98-.45-.75-.85-.72-.84-.86L2 12l.35-1.01.84-.86.85-.72.45-.75.02-.99-.1-1.18.22-1.13.73-.73 1.13-.22 1.18.1.99-.02.75-.45.72-.85.86-.84L12 2l1.01.35.86.84.72.85.75.45.99.02 1.18-.1 1.13.22.73.73.22 1.13-.1 1.18.02.99.45.75.85.72.84.86Z";

const HINTS = {
  verified: "Verified by Circles",
  founder: "Founder of Circles",
  affiliate: "Circles Affiliate: an official partner or representative",
} as const;

/** The marks after a name: verified, then one role. `tip` makes them explain themselves on a tap. */
export function Marks({ designation, verified, tip = false }: { designation?: Designation; verified?: boolean; tip?: boolean }) {
  const role = designation === "founder" || designation === "affiliate" ? designation : null;
  if (!verified && !role) return null;
  const seal = (
    <svg className="seal" viewBox="0 0 24 24" aria-hidden="true">
      <path d={SEAL} />
      <path d="M8 12.3l2.7 2.7L16.2 9.5" fill="none" />
    </svg>
  );
  const word = role && <span className={"role " + role}>{role === "founder" ? "Founder" : "Affiliate"}</span>;
  return (
    <span className="marks">
      {verified &&
        (tip ? (
          <button type="button" className="mark" popoverTarget="hint-verified" aria-label={HINTS.verified}>{seal}</button>
        ) : (
          <span className="mark" role="img" aria-label={HINTS.verified} title={HINTS.verified}>{seal}</span>
        ))}
      {word &&
        (tip ? (
          <button type="button" className="mark" popoverTarget={"hint-" + role} aria-label={HINTS[role!]}>{word}</button>
        ) : (
          <span className="mark" title={HINTS[role!]}>{word}</span>
        ))}
    </span>
  );
}

/** One explanation per mark, shared by every name on the page (see Marks). */
export function MarkHints() {
  return (
    <>
      {(Object.keys(HINTS) as (keyof typeof HINTS)[]).map((k) => (
        <div key={k} id={"hint-" + k} popover="auto" className="hint" role="tooltip">
          {k === "verified"
            ? "Verified. The Circles team has confirmed who this member is."
            : k === "founder"
              ? "Founder of Circles."
              : "Affiliate. An official Circles partner or representative. Affiliates are members like everyone else."}
        </div>
      ))}
    </>
  );
}

/** A long post shows its first lines; the rest is one tap away. */
const LONG = 420;

export function PostCard({ post, me, known, when, link = true }: { post: PostView; me: string; known: Set<string>; when: string; link?: boolean }) {
  const own = post.author === me;
  const profile = post.authorHandle ? "/app/people/" + post.authorHandle : "/app/network/members";
  const meta = [post.authorHandle ? "@" + post.authorHandle : null, when, post.audience === "connections" ? "Connections" : null, post.edited_at ? "Edited" : null].filter(Boolean);
  const long = link && (post.body.length > LONG || post.body.split("\n").length > 8);
  return (
    <article className="post" aria-label={"Post by " + post.authorName}>
      <Link className="side" href={profile} tabIndex={-1} aria-hidden="true">
        <Avatar name={post.authorName} src={post.authorAvatar} size={40} />
      </Link>
      <div className="main">
        <header>
          <span className="who">
            <Link className="name" href={profile}>{post.authorName}</Link>
            <Marks designation={post.designation} verified={post.verified} tip />
          </span>
          <PostMenu id={post.id} body={post.body} own={own} author={post.author} />
        </header>
        <div className="meta">{meta.join(" · ")}</div>
        <p className={long ? "body clamp" : "body"}>
          <Rich text={post.body} known={known} />
        </p>
        {long && <Link className="more" href={"/app/posts/" + post.id}>Show more</Link>}
        <Photos sources={post.media} by={post.authorName} />
        {post.gathering && (
          <Link className="row card attached" href={"/app/gatherings/" + post.gathering.id}>
            <Icon name="calendar" />
            <span className="grow serif">{post.gathering.title}</span>
            <span className="chev"><Icon name="chevron" /></span>
          </Link>
        )}
        {own && post.reactedBy?.length ? (
          <p className="appreciated">Appreciated by {post.reactedBy.join(", ")}</p>
        ) : null}
        <footer className="post-actions">
          {link ? (
            <Link className="act" href={"/app/posts/" + post.id} aria-label={post.comments ? `Replies, ${post.comments}` : "Reply"}>
              <Icon name="reply" />
              <span>{post.comments || ""}</span>
            </Link>
          ) : (
            <span className="act" aria-hidden="true"><Icon name="reply" /><span>{post.comments || ""}</span></span>
          )}
          {own ? <span className="act quiet" title="Only you see reactions to your posts."><Icon name="heart" /><span>{post.reactedBy?.length || ""}</span></span> : <Reactions post={post.id} mine={post.myReaction} />}
          <SaveButton post={post.id} saved={post.saved} />
          <ShareButton post={post.id} />
        </footer>
      </div>
    </article>
  );
}

/** A member's name with their marks, on its own line. */
export function Named({ p }: { p: { full_name?: string | null; designation?: string | null; verified?: boolean | null } }) {
  return (
    <span className="name who">
      <span className="text">{p.full_name || "A member"}</span>
      <Marks designation={p.designation as Designation} verified={!!p.verified} />
    </span>
  );
}

export function PersonRow({
  href,
  name,
  sub,
  avatar,
  meta,
  designation,
  verified,
}: {
  href: string;
  name: string;
  sub?: string;
  avatar?: string;
  meta?: ReactNode;
  designation?: Designation;
  verified?: boolean;
}) {
  return (
    <Link className="row" href={href}>
      <Avatar name={name} src={avatar} size={44} />
      <span className="grow">
        <span className="name who"><span className="text">{name}</span><Marks designation={designation} verified={verified} /></span>
        {sub && <span className="sub" style={{ display: "block" }}>{sub}</span>}
      </span>
      {meta}
      <span className="chev"><Icon name="chevron" /></span>
    </Link>
  );
}

/** Where a feature will be, or was, while staff have it switched off. */
export function Resting({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <div className="page">
      <Head title={title} />
      <Empty icon={icon} title="Resting for a moment" action={<Link className="btn" href="/app/today">Back to Today</Link>}>
        {children}
      </Empty>
    </div>
  );
}
