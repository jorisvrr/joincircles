import type { Metadata } from "next";
import { Head, PostCard } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { Bell } from "@/components/app/live";
import { Icon, type IconName } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { feed, upcomingGatherings } from "@/lib/server/feed";
import { ago, signed } from "@/lib/server/data";
import { greeting, planStatus } from "@/lib/platform";

export const metadata: Metadata = { title: "Today" };

const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Amsterdam" });
const short = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const dow = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Europe/Amsterdam" });
const dom = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "Europe/Amsterdam" });
const services: [string, string, IconName][] = [
  ["/app/concierge/new?category=chauffeur", "Chauffeur", "car"],
  ["/app/concierge/new?category=aviation", "Flights", "plane"],
  ["/app/concierge/new?category=dining", "Dining", "dining"],
  ["/app/gatherings/new", "Gatherings", "people"],
  ["/app/concierge", "All services", "sparkle"],
];

export default async function Today({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const v = await requireMember("/app/today");
  const { welcome } = await searchParams;
  const now = new Date();
  const [gatherings, { data: plans }, { posts, known }, avatar] = await Promise.all([
    upcomingGatherings(v, 12),
    v.supabase.from("plans").select("id, title, starts_at, status, location").gte("starts_at", now.toISOString()).neq("status", "cancelled").order("starts_at").limit(5),
    feed(v, { limit: 3 }),
    signed(v, "avatars", [v.profile.avatar_path]),
  ]);
  const invited = gatherings.filter((g) => g.mine === "invited").length;
  const happening = gatherings.filter((g) => g.mine !== "declined" && g.mine !== "left").slice(0, 8);
  const agenda = [
    ...gatherings.filter((g) => g.mine === "attending" || g.mine === "hosting").map((g) => ({ id: g.id, href: "/app/gatherings/" + g.id, title: g.title, at: g.starts_at, sub: g.area, pill: g.mine === "hosting" ? "Hosting" : "Attending" })),
    ...(plans ?? []).map((p) => ({ id: p.id, href: "/app/plans#" + p.id, title: p.title, at: p.starts_at!, sub: p.location, pill: planStatus[p.status as keyof typeof planStatus] })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5);
  const first = v.profile.preferred_name || v.profile.full_name.split(/\s+/)[0];
  return (
    <div className="page">
      <Head
        eyebrow={date.format(now)}
        title={`${greeting(now)}, ${first}`}
        actions={
          <>
            <Bell />
            <a href="/app/account" aria-label="Account" style={{ borderRadius: "50%" }}>
              <Avatar name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} size={44} />
            </a>
          </>
        }
      />
      {welcome && (
        <p className="notice success">
          Welcome to Circles, {first}. Your profile is live for the people you chose. Start with Network to find members you know.
        </p>
      )}

      <section className="section" aria-labelledby="happening">
        <div className="section-head">
          <h2 id="happening">Happening</h2>
          {invited > 0 ? <a href="/app/gatherings">{invited} invitation{invited > 1 ? "s" : ""}</a> : <a href="/app/gatherings">See all</a>}
        </div>
        <div className="happening">
          <a href="/app/gatherings/new">
            <span className="bubble create"><Icon name="plus" /></span>
            <span className="t">Create</span>
            <span className="w">A gathering</span>
          </a>
          {happening.map((g) => (
            <a key={g.id} href={"/app/gatherings/" + g.id}>
              <span className="bubble"><Icon name={g.mine === "invited" ? "messages" : "people"} /></span>
              <span className="t">{g.title}</span>
              <span className="w">{short.format(new Date(g.starts_at))}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="section concierge-card" aria-labelledby="concierge">
        <p className="secondary" style={{ display: "flex", gap: 10, alignItems: "center", margin: 0, fontWeight: 600 }}>
          <Icon name="concierge" />
          Your concierge
        </p>
        <h2 id="concierge">What can we arrange for you?</h2>
        <a className="ask" href="/app/concierge/new">
          <span>Ask the concierge team…</span>
          <span className="send" style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--accent)", color: "#000", display: "grid", placeItems: "center" }}>
            <Icon name="send" />
          </span>
        </a>
        <nav className="services" aria-label="Services">
          {services.map(([href, label, icon]) => (
            <a key={href} href={href}>
              <span className="icon"><Icon name={icon} /></span>
              {label}
            </a>
          ))}
        </nav>
      </section>

      <section className="section" aria-labelledby="agenda">
        <div className="section-head">
          <h2 id="agenda">Your agenda</h2>
          <a href="/app/plans">Plans</a>
        </div>
        {agenda.length ? (
          <ul className="list agenda" style={{ "--inset": "72px" } as React.CSSProperties}>
            {agenda.map((a) => (
              <li key={a.id}>
                <a className="row" href={a.href}>
                  <span className="date">
                    <small>{dow.format(new Date(a.at))}</small>
                    <b>{dom.format(new Date(a.at))}</b>
                  </span>
                  <span className="grow">
                    <span className="name" style={{ display: "block" }}>{a.title}</span>
                    <span className="sub" style={{ display: "block" }}>{[short.format(new Date(a.at)), a.sub].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="pill">{a.pill}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card secondary" style={{ margin: 0 }}>
            Nothing planned yet. Gatherings you join and arrangements the concierge confirms appear here.
          </p>
        )}
      </section>

      <section className="section" aria-labelledby="network">
        <div className="section-head">
          <h2 id="network">From your network</h2>
          <a href="/app/network">Network</a>
        </div>
        {posts.length ? (
          posts.map((p) => <PostCard key={p.id} post={p} me={v.id} known={known} when={ago(p.created_at)} />)
        ) : (
          <p className="card secondary" style={{ margin: 0 }}>
            When members you can see share something, it appears here, newest first. <a className="link" href="/app/network">Share the first post.</a>
          </p>
        )}
      </section>
    </div>
  );
}
