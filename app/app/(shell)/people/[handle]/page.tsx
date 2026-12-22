import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Marks, PostCard } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { ReportButton } from "@/components/app/interactive";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { feed } from "@/lib/server/feed";
import { ago, common, displayName, people, personFields, signed, verifiedOf, when } from "@/lib/server/data";
import { answerConnection, block, connect, disconnect } from "@/lib/actions/member";
import { communityName, linkKinds, openTo } from "@/lib/platform";

export const metadata: Metadata = { title: "Profile" };
const since = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });

export default async function Profile({ params }: { params: Promise<{ handle: string }> }) {
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "").toLowerCase();
  const v = await requireMember("/app/people/" + handle);
  if (!/^[a-z0-9_.]{1,30}$/.test(handle)) notFound();
  const { data: p } = await v.supabase.from("people").select(personFields).eq("handle", handle).maybeSingle();
  if (!p?.id) notFound();
  const self = p.id === v.id;
  const [{ data: link }, avatar, { posts, known }, { data: hosting }, { data: both }, , partner] = await Promise.all([
    self
      ? Promise.resolve({ data: null })
      : v.supabase.from("connections").select("requester, addressee, status").or(`requester.eq.${p.id},addressee.eq.${p.id}`).maybeSingle(),
    signed(v, "avatars", [p.avatar_path]),
    feed(v, { author: p.id, limit: 10 }),
    p.shows_gatherings && v.settings.gatherings
      ? v.supabase.from("gatherings").select("id, title, starts_at, area").eq("host", p.id).eq("status", "published").gt("ends_at", new Date().toISOString()).order("starts_at").limit(5)
      : Promise.resolve({ data: [] as { id: string; title: string; starts_at: string; area: string }[] }),
    self ? Promise.resolve({ data: null }) : v.supabase.rpc("mutual_connections", { other: p.id }),
    self ? null : v.supabase.rpc("note_activity", { what: "profile" }),
    p.designation === "affiliate"
      ? v.supabase.from("affiliate_profiles").select("organisation, services, expertise, places, website, offer").eq("member_id", p.id).maybeSingle()
      : null,
  ]);
  const a = partner?.data;
  const site = a?.website ? URL.parse(a.website) : null;
  const showsAffiliate = !!a && !!(a.organisation || a.services || a.expertise.length || a.places || site || a.offer);
  const mutual = [...(await people(v, both ?? [])).values()];
  const relation = self ? "self" : link?.status === "accepted" ? "connected" : link?.status === "pending" ? (link.requester === v.id ? "requested" : "incoming") : "none";
  const shared = {
    communities: (p.communities ?? []).filter((c) => v.profile.communities.includes(c)),
    interests: (p.interests ?? []).filter((i) => v.profile.interests.includes(i)),
  };
  const inCommon = [
    relation === "connected" ? "You're connected" : null,
    ...common({ ...shared, city: p.city && p.city === v.profile.city && p.country_code === v.profile.country_code && p.city }),
  ].filter(Boolean) as string[];
  const name = displayName(p);
  return (
    <div className="page">
      <div className="bar">
        <Link className="back" href="/app/network/members"><Icon name="back" />Members</Link>
        {!self && (
          <details className="menu">
            <summary className="round" aria-label="More"><Icon name="more" /></summary>
            <div className="sheet">
              {relation === "connected" && (
                <ActionButton className="" action={disconnect.bind(null, p.id)} confirm={`Remove ${name} from your connections? They aren't told.`}>
                  Remove connection
                </ActionButton>
              )}
              <ReportButton kind="member" target={p.id} subject={p.id} />
              <ActionButton className="destructive" action={block.bind(null, p.id)} confirm={`Block ${name}? You won't see each other anywhere in Circles. They aren't told.`}>
                Block
              </ActionButton>
            </div>
          </details>
        )}
      </div>
      <header className="profile">
        <div className="cover" aria-hidden="true" />
        <div className="top">
          <Avatar name={name} src={avatar.get(p.avatar_path ?? "")} size={88} />
        </div>
        <h1 className="who">{name}<Marks designation={p.designation} verified={verifiedOf(p)} tip /></h1>
        <p className="handle">@{p.handle}{p.pronouns ? " · " + p.pronouns : ""}</p>
        {(p.headline || p.company) && <p className="headline">{[p.headline, p.company].filter(Boolean).join(" at ")}</p>}
        <p className="facts">
          {[p.city && [p.city, p.country].filter(Boolean).join(", "), "Member since " + (p.joined_at ? since.format(new Date(p.joined_at)) : "recently")].filter(Boolean).join(" · ")}
        </p>
        {mutual.length > 0 && (
          <p className="known">
            <span className="stack-faces" aria-hidden="true">{mutual.slice(0, 3).map((m) => <Avatar key={m.id} name={displayName(m)} src={m.avatar} size={22} />)}</span>
            You both know {mutual.slice(0, 2).map((m) => m.first_name || displayName(m)).join(" and ")}
            {mutual.length > 2 ? ` and ${mutual.length - 2} other${mutual.length === 3 ? "" : "s"}` : ""}
          </p>
        )}
        <div className="profile-actions">
          {self && <Link className="btn primary" href="/app/account/profile">Edit profile</Link>}
          {relation === "connected" && (
            <>
              <Link className="btn primary" href={"/app/messages/new?to=" + p.handle}><Icon name="messages" />Message</Link>
              <span className="btn ghost" aria-disabled="true"><Icon name="check" />Connected</span>
            </>
          )}
          {relation === "none" && (
            <>
              <ActionButton className="btn primary" action={connect.bind(null, p.id, "")}>Connect</ActionButton>
              <Link className="btn ghost" href={"/app/messages/new?to=" + p.handle}>Message</Link>
            </>
          )}
          {relation === "requested" && <span className="btn ghost" aria-disabled="true">Requested</span>}
          {relation === "incoming" && (
            <>
              <ActionButton className="btn primary" action={answerConnection.bind(null, p.id, true)}>Accept</ActionButton>
              <ActionButton className="btn ghost" action={answerConnection.bind(null, p.id, false)}>Decline</ActionButton>
            </>
          )}
        </div>
      </header>

      {self && <p className="notice">This is how members see your profile. Sections you've kept for connections or only yourself are hidden from others.</p>}

      {!self && inCommon.length > 0 && (
        <section className="section" aria-labelledby="common">
          <div className="section-head"><h2 id="common">In common</h2></div>
          <div className="tags">{inCommon.map((l) => <span key={l} className="tag shared">{l}</span>)}</div>
        </section>
      )}

      <section className="section" aria-labelledby="about">
        <div className="section-head"><h2 id="about">About</h2></div>
        <dl className="kv card" style={{ margin: 0 }}>
          {p.currently && (<><dt>Current project</dt><dd>{p.currently}</dd></>)}
          {p.bio && (<><dt className="sr-only">About</dt><dd className="bio">{p.bio}</dd></>)}
          {p.looking_for && (<><dt>Looking for</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.looking_for}</dd></>)}
          {!!p.specialties?.length && (
            <><dt>Specialties</dt><dd><span className="tags">{p.specialties.map((s) => <span key={s} className="tag">{s}</span>)}</span></dd></>
          )}
          {p.industry && (<><dt>Industry</dt><dd>{p.industry}</dd></>)}
          {!!p.communities?.length && (
            <><dt>Communities</dt><dd><span className="tags">{p.communities.map((c) => <span key={c} className={"tag" + (shared.communities.includes(c) && !self ? " shared" : "")}>{communityName[c]}</span>)}</span></dd></>
          )}
          {!!p.interests?.length && (
            <><dt>Interests</dt><dd><span className="tags">{p.interests.map((i) => <span key={i} className={"tag" + (shared.interests.includes(i) && !self ? " shared" : "")}>{i}</span>)}</span></dd></>
          )}
          {!!p.open_to?.length && (
            <><dt>Open to</dt><dd><span className="tags">{p.open_to.map((o) => <span key={o} className="tag">{openTo[o as keyof typeof openTo]}</span>)}</span></dd></>
          )}
          {Array.isArray(p.links) && p.links.length > 0 && (
            <><dt>Links</dt><dd className="stack" style={{ gap: 6 }}>
              {(p.links as { kind: keyof typeof linkKinds; url: string }[]).map((l) => (
                <a key={l.url} className="link" href={l.url} rel="noreferrer nofollow" target="_blank">
                  {linkKinds[l.kind]} · {new URL(l.url).hostname.replace(/^www\./, "")}
                </a>
              ))}
            </dd></>
          )}
        </dl>
      </section>

      {showsAffiliate && a && (
        <section className="section" aria-labelledby="affiliate">
          <div className="section-head"><h2 id="affiliate">As a Circles Affiliate</h2></div>
          <dl className="kv card" style={{ margin: 0 }}>
            {a.organisation && (<><dt>Organisation</dt><dd>{a.organisation}</dd></>)}
            {a.offer && (<><dt>For Circles members</dt><dd style={{ whiteSpace: "pre-wrap" }}>{a.offer}</dd></>)}
            {a.services && (<><dt>Services</dt><dd style={{ whiteSpace: "pre-wrap" }}>{a.services}</dd></>)}
            {!!a.expertise.length && (
              <><dt>Expertise</dt><dd><span className="tags">{a.expertise.map((e) => <span key={e} className="tag">{e}</span>)}</span></dd></>
            )}
            {a.places && (<><dt>Works in</dt><dd>{a.places}</dd></>)}
            {site && (<><dt>Website</dt><dd><a className="link" href={site.href} rel="noreferrer nofollow" target="_blank">{site.hostname.replace(/^www\./, "")}</a></dd></>)}
          </dl>
        </section>
      )}

      {!!hosting?.length && (
        <section className="section">
          <div className="section-head"><h2>Hosting</h2></div>
          <ul className="list">
            {hosting.map((g) => (
              <li key={g.id}><Link className="row" href={"/app/gatherings/" + g.id}><span className="grow"><span className="name serif" style={{ display: "block", fontSize: 17 }}>{g.title}</span><span className="sub" style={{ display: "block" }}>{[when(g.starts_at), g.area].filter(Boolean).join(" · ")}</span></span><span className="chev"><Icon name="chevron" /></span></Link></li>
            ))}
          </ul>
        </section>
      )}

      {v.settings.feed && <section className="section">
        <div className="section-head"><h2>Posts</h2></div>
        {posts.length ? <div className="feed">{posts.map((post) => <PostCard key={post.id} post={post} me={v.id} known={known} when={ago(post.created_at)} />)}</div> : <p className="card secondary">No posts you can see yet.</p>}
      </section>}
    </div>
  );
}
