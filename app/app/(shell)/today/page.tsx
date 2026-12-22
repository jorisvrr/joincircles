import Link from "next/link";
import type { Metadata } from "next";
import { Marks, PersonRow, PostCard } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { Bell } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import { Orbit } from "@/components/brand";
import { requireMember } from "@/lib/server/viewer";
import { feed, upcomingGatherings } from "@/lib/server/feed";
import { ago, common, displayName, people, signed, verifiedOf } from "@/lib/server/data";
import { seenWelcome } from "@/lib/actions/onboarding";
import { completeness, greeting, planStatus } from "@/lib/platform";

export const metadata: Metadata = { title: "Today" };

const zone = { timeZone: "Europe/Amsterdam" };
const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", ...zone });
const short = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", ...zone });
const dow = new Intl.DateTimeFormat("en-GB", { weekday: "short", ...zone });
const dom = new Intl.DateTimeFormat("en-GB", { day: "numeric", ...zone });
const daysAgo = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

export default async function Today() {
  const v = await requireMember("/app/today");
  const { settings } = v;
  const now = new Date();
  const none = Promise.resolve({ data: null });
  const [gatherings, { data: plans }, { posts, known }, avatar, { data: mine }, { data: asked }, { data: inbox }, { data: fresh }, { data: ideas }, { data: news }] =
    await Promise.all([
      upcomingGatherings(v, 12),
      v.supabase.from("plans").select("id, title, starts_at, status, location").gte("starts_at", now.toISOString()).neq("status", "cancelled").order("starts_at").limit(5),
      feed(v, { limit: 5 }),
      signed(v, "avatars", [v.profile.avatar_path]),
      v.supabase.from("member_settings").select("welcomed_at").maybeSingle(),
      v.supabase.from("connections").select("requester").eq("addressee", v.id).eq("status", "pending"),
      settings.messaging ? v.supabase.rpc("inbox") : none,
      settings.discovery ? v.supabase.from("people").select("id").neq("id", v.id).gte("joined_at", daysAgo(30)).order("joined_at", { ascending: false }).limit(12) : none,
      settings.discovery ? v.supabase.rpc("introductions", { most: 3 }) : none,
      v.supabase.from("announcements").select("id, title, created_at").gte("created_at", daysAgo(14)).order("created_at", { ascending: false }).limit(1),
    ]);
  const talks = (inbox ?? []).filter((c) => !c.archived);
  const who = await people(v, [
    ...(asked ?? []).map((r) => r.requester), ...talks.map((c) => c.other), ...(fresh ?? []).map((p) => p.id), ...(ideas ?? []).map((i) => i.id),
  ]);
  const requests = (asked ?? []).filter((r) => who.has(r.requester)).length;
  const letters = talks.filter((c) => c.state === "request_in" && who.has(c.other)).length;
  const unread = talks.filter((c) => c.state !== "request_in" && c.unread > 0 && who.has(c.other)).length;
  const invited = gatherings.filter((g) => g.mine === "invited").length;
  const waiting = [
    [requests, requests === 1 ? "wants to connect" : "want to connect", "/app/network/requests", "connect"],
    [letters, letters === 1 ? "message request" : "message requests", "/app/network/requests", "letters"],
    [unread, unread === 1 ? "unread conversation" : "unread conversations", "/app/messages", "unread"],
    [invited, invited === 1 ? "invitation" : "invitations", "/app/gatherings", "invited"],
  ].filter(([n]) => n) as [number, string, string, string][];
  const recent = talks.filter((c) => c.state === "active" && c.last_message_at && who.has(c.other)).slice(0, 3);
  const happening = gatherings.filter((g) => g.mine !== "declined" && g.mine !== "left").slice(0, 8);
  const agenda = [
    ...gatherings.filter((g) => g.mine === "attending" || g.mine === "hosting").map((g) => ({ id: g.id, href: "/app/gatherings/" + g.id, title: g.title, at: g.starts_at, sub: g.area, pill: g.mine === "hosting" ? "Hosting" : "Attending" })),
    ...(plans ?? []).map((p) => ({ id: p.id, href: "/app/plans#" + p.id, title: p.title, at: p.starts_at!, sub: p.location, pill: planStatus[p.status as keyof typeof planStatus] })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5);
  const introductions = (ideas ?? []).filter((i) => who.has(i.id));
  const newcomers = (fresh ?? []).flatMap((p) => who.get(p.id!) ?? []);
  const first = v.profile.preferred_name || v.profile.first_name || v.profile.full_name.split(/\s+/)[0];
  const profile = completeness(v.profile);
  const askers = (asked ?? []).flatMap((r) => who.get(r.requester) ?? []);
  const others = waiting.filter(([, , href, kind]) => kind !== "connect");
  return (
    <div className="page with-context">
      <div className="today-brand">
        <Link className="brand-mark" href="/app/today" aria-label="Circles, Today"><Orbit /></Link>
      </div>
      <header className="today-head">
        <div className="titles">
          <h1>{greeting(now)}, {first}</h1>
          <p className="date">
            {date.format(now)}
            {settings.beta && <small className="beta">Beta</small>}
          </p>
        </div>
        <div className="head-actions">
          <Bell />
          <Link href="/app/account" aria-label="Account" className="me">
            <Avatar name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} size={36} />
          </Link>
        </div>
      </header>
      <div className="primary">

      {mine && !mine.welcomed_at && (
        <section className="first" aria-labelledby="welcome">
          <Orbit draw />
          <h2 id="welcome">Welcome to Circles.</h2>
          {settings.beta && <p>You're among the first members to experience Circles.</p>}
          <p>{settings.beta ? "Explore the network, meet other members and help shape what comes next." : "Explore the network and meet other members."}</p>
          <ActionButton className="btn primary" action={seenWelcome}>Begin</ActionButton>
        </section>
      )}

      {news?.[0] && (
        <Link className="row card news" href={"/app/announcements/" + news[0].id}>
          <span className="grow">
            <span className="sub" style={{ display: "block" }}>From Circles · {ago(news[0].created_at)}</span>
            <span className="name" style={{ display: "block" }}>{news[0].title}</span>
          </span>
          <span className="chev"><Icon name="chevron" /></span>
        </Link>
      )}

      {others.length > 0 && (
        <section className="section" aria-label="Waiting for you">
          <div className="waiting">
            {others.map(([n, label, href]) => (
              <Link key={label} href={href}><b>{n}</b><span>{label}</span></Link>
            ))}
          </div>
        </section>
      )}

      {(agenda.length > 0 || happening.length > 0) && (
        <section className="section" aria-labelledby="ahead">
          <div className="section-head">
            <h2 id="ahead">Coming up</h2>
            <Link href={settings.gatherings ? "/app/gatherings" : "/app/plans"}>See all</Link>
          </div>
          {agenda.length > 0 && (
            <ul className="list agenda" style={{ "--inset": "68px" } as React.CSSProperties}>
              {agenda.map((a) => (
                <li key={a.id}>
                  <Link className="row" href={a.href}>
                    <span className="date">
                      <small>{dow.format(new Date(a.at))}</small>
                      <b>{dom.format(new Date(a.at))}</b>
                    </span>
                    <span className="grow">
                      <span className="name" style={{ display: "block" }}>{a.title}</span>
                      <span className="sub" style={{ display: "block" }}>{[short.format(new Date(a.at)), a.sub].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="pill">{a.pill}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {happening.length > 0 && (
            <div className="happening">
              {happening.map((g) => (
                <Link key={g.id} href={"/app/gatherings/" + g.id}>
                  <span className="t">{g.title}</span>
                  <span className="w">{g.mine === "invited" ? "You're invited" : short.format(new Date(g.starts_at))}{g.area ? " · " + g.area : ""}</span>
                </Link>
              ))}
              <Link href="/app/gatherings/new" className="create"><Icon name="plus" /><span className="t">Host one</span></Link>
            </div>
          )}
        </section>
      )}
      {settings.gatherings && agenda.length === 0 && happening.length === 0 && (
        <Link className="row card host" href="/app/gatherings/new">
          <span className="icon"><Icon name="plus" /></span>
          <span className="grow">
            <span className="name" style={{ display: "block" }}>Host a gathering</span>
            <span className="sub" style={{ display: "block" }}>A dinner, a walk, a studio visit: members nearby can join.</span>
          </span>
          <span className="chev"><Icon name="chevron" /></span>
        </Link>
      )}

      {askers.length > 0 && (
        <section className="section" aria-labelledby="asked">
          <div className="section-head">
            <h2 id="asked">Connection requests</h2>
            <Link href="/app/network/requests">See all</Link>
          </div>
          <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>
            {askers.slice(0, 3).map((p) => (
              <li key={p.id}>
                <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} avatar={p.avatar} designation={p.designation} verified={verifiedOf(p)} sub="wants to connect" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {settings.feed && (
        <section className="section" aria-labelledby="network">
          <div className="section-head">
            <h2 id="network">From the network</h2>
            <Link href="/app/network">See all</Link>
          </div>
          {posts.length ? (
            <div className="feed">
              {posts.map((p) => <PostCard key={p.id} post={p} me={v.id} known={known} when={ago(p.created_at)} />)}
            </div>
          ) : (
            <Link className="row card host" href="/app/network">
              <span className="icon"><Icon name="compose" /></span>
              <span className="grow">
                <span className="name" style={{ display: "block" }}>It's quiet here, for now</span>
                <span className="sub" style={{ display: "block" }}>Be the first to share something.</span>
              </span>
              <span className="chev"><Icon name="chevron" /></span>
            </Link>
          )}
        </section>
      )}

      </div>
      {/* Beside the day's news on a wide screen, below it on a phone, in the same order. */}
      <aside className="context" aria-label="More for you">
      {introductions.length > 0 && (
        <section className="section" aria-labelledby="ideas">
          <div className="section-head">
            <h2 id="ideas">You may like to know</h2>
          </div>
          <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>
            {introductions.map((i) => {
              const p = who.get(i.id)!;
              const why = common({ mutual: i.mutual, communities: i.shared_communities, interests: i.shared_interests, city: i.same_city && p.city });
              return (
                <li key={i.id}>
                  <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} avatar={p.avatar} designation={p.designation} verified={verifiedOf(p)} sub={why.slice(0, 2).join(" · ")} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {recent.length > 0 && (
        <section className="section" aria-labelledby="talks">
          <div className="section-head">
            <h2 id="talks">Conversations</h2>
            <Link href="/app/messages">Messages</Link>
          </div>
          <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>
            {recent.map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id}>
                  <Link className="row" href={"/app/messages/" + c.conversation_id}>
                    <Avatar name={displayName(p)} src={p.avatar} size={40} />
                    <span className="grow">
                      <span className="name who"><span className="text">{displayName(p)}</span><Marks designation={p.designation} verified={verifiedOf(p)} /></span>
                      <span className="sub" style={{ display: "block" }}>{c.last_deleted ? "Message deleted" : (c.last_sender === v.id ? "You: " : "") + (c.last_body || "Photo")}</span>
                    </span>
                    <span className="meta">{ago(c.last_message_at)}</span>
                    {c.unread > 0 && <span className="unread" aria-label={c.unread + " unread"}>{c.unread}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {newcomers.length > 0 && (
        <section className="section" aria-labelledby="new">
          <div className="section-head">
            <h2 id="new">New members</h2>
            <Link href="/app/network/members">All members</Link>
          </div>
          <ul className="faces">
            {newcomers.map((p) => (
              <li key={p.id}>
                <Link href={"/app/people/" + p.handle}>
                  <Avatar name={displayName(p)} src={p.avatar} size={60} />
                  <span>{p.first_name || displayName(p)}<small>{p.headline}</small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {settings.concierge && (
        <section className="section concierge-card" aria-labelledby="concierge">
          <p className="secondary" style={{ display: "flex", gap: 10, alignItems: "center", margin: 0, fontWeight: 600 }}>
            <Icon name="concierge" />
            Your concierge
          </p>
          <h2 id="concierge">What can we arrange for you?</h2>
          <Link className="ask" href="/app/concierge/new">
            <span>Ask the concierge team…</span>
            <Icon name="chevron" />
          </Link>
        </section>
      )}

      {profile.next && (
        <section className="section card" aria-labelledby="profile">
          <h2 className="title3" id="profile">Your profile is {profile.percent}% complete</h2>
          <div className="meter" aria-hidden="true"><i style={{ width: profile.percent + "%" }} /></div>
          <Link className="link" href="/app/account/profile">{profile.next}</Link>
        </section>
      )}
      </aside>
    </div>
  );
}
