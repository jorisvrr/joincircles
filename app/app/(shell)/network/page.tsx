import Link from "next/link";
import { ContextColumn } from "@/components/app/context-column";
import type { Metadata } from "next";
import { Empty, PostCard } from "@/components/app/blocks";
import { Composer } from "@/components/app/interactive";
import { NetworkHead } from "@/components/app/network-head";
import { requireMember } from "@/lib/server/viewer";
import { feed, scopes, type Scope } from "@/lib/server/feed";
import { ago, signed } from "@/lib/server/data";

export const metadata: Metadata = { title: "Network" };

const names: Record<Scope, [label: string, title: string, text: string]> = {
  all: ["Everyone", "Nothing shared yet", "What members share appears here, newest first. Nothing is ranked."],
  connections: ["Connections", "Nothing from your connections yet", "Posts from members you're connected with appear here."],
  near: ["Near you", "Nothing nearby yet", "Posts from members in your country appear here."],
  saved: ["Saved", "Nothing saved yet", "Posts you save are kept here. Only you can see them."],
};

export default async function Network({ searchParams }: { searchParams: Promise<{ show?: string; before?: string; blocked?: string; compose?: string }> }) {
  const v = await requireMember("/app/network");
  const params = await searchParams;
  const scope = scopes.find((s) => s === params.show) ?? "all";
  const before = params.before && !Number.isNaN(Date.parse(params.before)) ? params.before : undefined;
  const [{ posts, known, more }, avatar] = await Promise.all([feed(v, { scope, before }), signed(v, "avatars", [v.profile.avatar_path])]);
  const [, title, text] = names[scope];
  const link = (to: Scope, from?: string) => {
    const query = new URLSearchParams({ ...(to === "all" ? {} : { show: to }), ...(from ? { before: from } : {}) }).toString();
    return "/app/network" + (query && "?" + query);
  };
  return (
    <div className="page with-context">
      <div className="primary">
      <NetworkHead v={v} view="activity" />
      {params.blocked && <p className="notice success" style={{ marginBottom: 16 }}>Blocked. You won't see each other anywhere in Circles.</p>}
      {v.settings.feed ? (
        <>
          <nav className="chips scroll" aria-label="Show">
            {scopes.map((s) => (
              <Link key={s} className="chip tag" href={link(s)} aria-current={s === scope ? "page" : undefined}>{names[s][0]}</Link>
            ))}
          </nav>
          {!before && scope !== "saved" && <Composer me={v.id} name={v.profile.full_name} avatar={avatar.get(v.profile.avatar_path ?? "")} open={params.compose === "1"} />}
          <div>
            {posts.length ? (
              <div className="feed">{posts.map((p) => <PostCard key={p.id} post={p} me={v.id} known={known} when={ago(p.created_at)} />)}</div>
            ) : (
              <Empty icon={scope === "saved" ? "bookmark" : "network"} title={before ? "That's everything" : title}>
                {before ? "You've reached the beginning." : text}
              </Empty>
            )}
          </div>
          {more && (
            <p style={{ textAlign: "center" }}>
              <Link className="btn" href={link(scope, more)}>Earlier posts</Link>
            </p>
          )}
        </>
      ) : (
        <Empty icon="network" title="Resting for a moment">Posts are switched off just now. Everything shared so far is safe.</Empty>
      )}
      </div>
      <ContextColumn />
    </div>
  );
}
