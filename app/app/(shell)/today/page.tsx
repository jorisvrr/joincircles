import type { Metadata } from "next";
import { Founder, Head, PostCard } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { Bell } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import { Orbit } from "@/components/brand";
import { requireMember } from "@/lib/server/viewer";
import { feed, upcomingGatherings } from "@/lib/server/feed";
import { ago, common, displayName, people, signed } from "@/lib/server/data";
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
    [requests, requests === 1 ? "wants to connect" : "want to connect", "/app/network/requests"],
    [letters, letters === 1 ? "message request" : "message requests", "/app/network/requests"],
    [unread, unread === 1 ? "unread conversation" : "unread conversations", "/app/messages"],
    [invited, invited === 1 ? "invitation" : "invitations", "/app/gatherings"],
  ].filter(([n]) => n) as [number, string, string][];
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
  return (
    <div className="page">
      <Head
        eyebrow={<>{date.format(now)}{settings.beta && <small className="beta">Beta</small>}</>}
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
        <a className="row card" href={"/app/announcements/" + news[0].id} style={{ marginTop: 16 }}>
          <span className="grow">
            <span className="sub" style={{ display: "block" }}>From Circles · {ago(news[0].created_at)}</span>
            <span className="name" style={{ display: "block" }}>{news[0].title}</span>
          </span>
          <span className="chev"><Icon name="chevron" /></span>
        </a>
      )}

      {waiting.length > 0 && (
        <section className="section" aria-label="Waiting for you">
          <div className="waiting">
            {waiting.map(([n, label, href]) => (
              <a key={label} href={href}><b>{n}</b><span>{label}</span></a>
            ))}
          </div>
        </section>
      )}

      {settings.gatherings && (
        <section className="section" aria-labelledby="happening">
          <div className="section-head">
            <h2 id="happening">Gatherings</h2>
            <a href="/app/gatherings">See all</a>
          </div>
          <div className="happening">
            <a href="/app/gatherings/new">
              <span className="bubble create"><Icon name="plus" /></span>
              <span className="t">Host one</span>
            </a>
            {happening.map((g) => (
              <a key={g.id} href={"/app/gatherings/" + g.id}>
                <span className="bubble"><Icon name={g.mine === "invited" ? "messages" : "people"} /></span>
                <span className="t">{g.title}</span>
                <span className="w">{g.mine === "invited" ? "You're invited" : short.format(new Date(g.starts_at))}</span>
              </a>
            ))}
          </div>
        </section>
      )}

      {agenda.length > 0 && (
        <section className="section" aria-labelledby="agenda">
          <div className="section-head">
            <h2 id="agenda">Your agenda</h2>
            <a href="/app/plans">Plans</a>
          </div>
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
        </section>
      )}

      {recent.length > 0 && (
        <section className="section" aria-labelledby="talks">
          <div className="section-head">
            <h2 id="talks">Conversations</h2>
            <a href="/app/messages">Messages</a>
          </div>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {recent.map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id}>
                  <a className="row" href={"/app/messages/" + c.conversation_id}>
                    <Avatar name={displayName(p)} src={p.avatar} />
                    <span className="grow">
                      <span className="name" style={{ display: "block" }}>{displayName(p)}</span>
                      <span className="sub" style={{ display: "block" }}>{c.last_deleted ? "Message deleted" : (c.last_sender === v.id ? "You: " : "") + (c.last_body || "Photo")}</span>
                    </span>
                    <span className="meta">{ago(c.last_message_at)}</span>
                    {c.unread > 0 && <span className="unread" aria-label={c.unread + " unread"}>{c.unread}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {introductions.length > 0 && (
        <section className="section" aria-labelledby="ideas">
          <div className="section-head">
            <h2 id="ideas">You may like to know</h2>
          </div>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {introductions.map((i) => {
              const p = who.get(i.id)!;
              const why = common({ mutual: i.mutual, communities: i.shared_communities, interests: i.shared_interests, city: i.same_city && p.city });
              return (
                <li key={i.id}>
                  <a className="row" href={"/app/people/" + p.handle}>
                    <Avatar name={displayName(p)} src={p.avatar} />
                    <span className="grow">
                      <span className="name" style={{ display: "block" }}>{displayName(p)}{p.designation === "founder" && <Founder />}</span>
                      <span className="sub" style={{ display: "block" }}>{why.slice(0, 2).join(" · ")}</span>
                    </span>
                    <span className="chev"><Icon name="chevron" /></span>
                  </a>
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
            <a href="/app/network/members">All members</a>
          </div>
          <ul className="faces">
            {newcomers.map((p) => (
              <li key={p.id}>
                <a href={"/app/people/" + p.handle}>
                  <Avatar name={displayName(p)} src={p.avatar} size={72} />
                  <span>{p.first_name || displayName(p)}<small>{p.headline}</small></span>
                </a>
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
          <a className="ask" href="/app/concierge/new">
            <span>Ask the concierge team…</span>
            <Icon name="chevron" />
          </a>
        </section>
      )}

      {settings.feed && (
        <section className="section" aria-labelledby="network">
          <div className="section-head">
            <h2 id="network">From the network</h2>
            <a href="/app/network">See all</a>
          </div>
          {posts.length ? (
            posts.map((p) => <PostCard key={p.id} post={p} me={v.id} known={known} when={ago(p.created_at)} />)
          ) : (
            <p className="card secondary" style={{ margin: 0 }}>
              It's quiet here, for now. <a className="link" href="/app/network">Be the first to share something.</a>
            </p>
          )}
        </section>
      )}

      {profile.next && (
        <section className="section card" aria-labelledby="profile">
          <h2 className="title3" id="profile">Your profile is {profile.percent}% complete</h2>
          <div className="meter" aria-hidden="true"><i style={{ width: profile.percent + "%" }} /></div>
          <a className="link" href="/app/account/profile">{profile.next}</a>
        </section>
      )}
    </div>
  );
}
