import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Founder, PostCard } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { ReportButton } from "@/components/app/interactive";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { feed } from "@/lib/server/feed";
import { ago, common, displayName, people, personFields, signed, when } from "@/lib/server/data";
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
  const [{ data: link }, avatar, { posts, known }, { data: hosting }, { data: both }] = await Promise.all([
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
  ]);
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
        <a className="back" href="/app/network/members"><Icon name="back" />Members</a>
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
      <header className="profile-head">
        <Avatar name={name} src={avatar.get(p.avatar_path ?? "")} size={104} />
        <h1>{name}{p.designation === "founder" && <Founder />}</h1>
        <span className="handle">@{p.handle}{p.pronouns ? " · " + p.pronouns : ""}</span>
        <span>{[p.headline, p.company].filter(Boolean).join(", ")}</span>
        {p.city && <span className="secondary">{[p.city, p.country].filter(Boolean).join(", ")}</span>}
        <div className="btn-row" style={{ justifyContent: "center", marginTop: 10 }}>
          {self && <a className="btn primary" href="/app/account/profile">Edit profile</a>}
          {relation === "connected" && <a className="btn primary" href={"/app/messages/new?to=" + p.handle}><Icon name="messages" />Message</a>}
          {relation === "none" && (
            <>
              <ActionButton className="btn primary" action={connect.bind(null, p.id, "")}>Connect</ActionButton>
              <a className="btn" href={"/app/messages/new?to=" + p.handle}>Message</a>
            </>
          )}
          {relation === "requested" && <span className="pill">Requested</span>}
          {relation === "incoming" && (
            <>
              <ActionButton className="btn primary" action={answerConnection.bind(null, p.id, true)}>Accept</ActionButton>
              <ActionButton className="btn" action={answerConnection.bind(null, p.id, false)}>Decline</ActionButton>
            </>
          )}
        </div>
      </header>

      {self && <p className="notice">This is how members see your profile. Sections you've kept for connections or only yourself are hidden from others.</p>}

      {!self && inCommon.length > 0 && (
        <section className="card section">
          <h2 className="title3">In common</h2>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>{inCommon.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      )}

      {mutual.length > 0 && (
        <section className="section" aria-labelledby="mutual">
          <div className="section-head"><h2 id="mutual">You both know</h2></div>
          <ul className="faces">
            {mutual.slice(0, 20).map((m) => (
              <li key={m.id}>
                <a href={"/app/people/" + m.handle}><Avatar name={displayName(m)} src={m.avatar} size={60} /><span>{m.first_name || displayName(m)}</span></a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card section">
        <dl className="kv" style={{ margin: 0 }}>
          {p.currently && (<><dt>Current project</dt><dd>{p.currently}</dd></>)}
          {p.bio && (<><dt>About</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.bio}</dd></>)}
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
          <dt>Member since</dt><dd>{p.joined_at ? since.format(new Date(p.joined_at)) : "Recently"}</dd>
        </dl>
      </section>

      {!!hosting?.length && (
        <section className="section">
          <div className="section-head"><h2>Hosting</h2></div>
          <ul className="list">
            {hosting.map((g) => (
              <li key={g.id}><a className="row" href={"/app/gatherings/" + g.id}><span className="grow"><span className="name serif" style={{ display: "block", fontSize: 19 }}>{g.title}</span><span className="sub" style={{ display: "block" }}>{[when(g.starts_at), g.area].filter(Boolean).join(" · ")}</span></span><span className="chev"><Icon name="chevron" /></span></a></li>
            ))}
          </ul>
        </section>
      )}

      {v.settings.feed && <section className="section">
        <div className="section-head"><h2>Posts</h2></div>
        {posts.length ? posts.map((post) => <PostCard key={post.id} post={post} me={v.id} known={known} when={ago(post.created_at)} />) : <p className="card secondary">No posts you can see yet.</p>}
      </section>}
    </div>
  );
}
