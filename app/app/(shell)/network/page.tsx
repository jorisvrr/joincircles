import type { Metadata } from "next";
import { Empty, Head, PersonRow, PostCard } from "@/components/app/blocks";
import { Composer } from "@/components/app/interactive";
import { ActionButton } from "@/components/app/form";
import { MessagesButton } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import { requireMember, type Viewer } from "@/lib/server/viewer";
import { feed } from "@/lib/server/feed";
import { ago, displayName, people, personFields, signed, type Person } from "@/lib/server/data";
import { answerConnection } from "@/lib/actions/member";
import { communities, communityName, interests } from "@/lib/platform";

export const metadata: Metadata = { title: "Network" };

type Params = { view?: string; before?: string; community?: string; interest?: string; city?: string; blocked?: string };

export default async function Network({ searchParams }: { searchParams: Promise<Params> }) {
  const v = await requireMember("/app/network");
  const params = await searchParams;
  const view = params.view === "members" || params.view === "requests" ? params.view : "activity";
  const { count: requests } = await v.supabase
    .from("connections")
    .select("id", { count: "exact", head: true })
    .eq("addressee", v.id)
    .eq("status", "pending");
  return (
    <div className="page">
      <Head
        title="Network"
        actions={
          <>
            <MessagesButton />
            <a className="round" href="/app/account/privacy" aria-label="Privacy">
              <Icon name="hand" />
            </a>
          </>
        }
      />
      {params.blocked && <p className="notice success">Blocked. They won't see you, and you won't see them, anywhere in Circles.</p>}
      <nav className="segmented" aria-label="Network">
        <a href="/app/network" aria-current={view === "activity" ? "page" : undefined}>Activity</a>
        <a href="/app/network?view=members" aria-current={view === "members" ? "page" : undefined}>Members</a>
        <a href="/app/network?view=requests" aria-current={view === "requests" ? "page" : undefined}>
          Requests{requests ? ` (${requests})` : ""}
        </a>
      </nav>
      {view === "activity" && <Activity v={v} before={params.before} />}
      {view === "members" && <Members v={v} params={params} />}
      {view === "requests" && <Requests v={v} />}
    </div>
  );
}

async function Activity({ v, before }: { v: Viewer; before?: string }) {
  const valid = before && !Number.isNaN(Date.parse(before)) ? before : undefined;
  const [{ posts, known }, avatar] = await Promise.all([feed(v, { before: valid, limit: 20 }), signed(v, "avatars", [v.profile.avatar_path])]);
  return (
    <>
      {!valid && <Composer name={v.profile.full_name} avatar={avatar.get(v.profile.avatar_path ?? "")} />}
      <div style={{ marginTop: 16 }}>
        {posts.length ? (
          posts.map((p) => <PostCard key={p.id} post={p} me={v.id} known={known} when={ago(p.created_at)} />)
        ) : (
          <Empty icon="network" title={valid ? "That's everything" : "Nothing shared yet"}>
            {valid ? "You've reached the beginning." : "Posts from members you can see appear here, newest first. Nothing is ranked."}
          </Empty>
        )}
      </div>
      {posts.length === 20 && (
        <p style={{ textAlign: "center" }}>
          <a className="btn" href={"/app/network?before=" + encodeURIComponent(posts[posts.length - 1].created_at)}>Earlier posts</a>
        </p>
      )}
    </>
  );
}

/** "Matches: Founders · in Amsterdam · likes Design", or the first thing in common. No scores. */
function reason(p: Person, me: Viewer, filters: Params) {
  const parts: string[] = [];
  if (filters.community && p.communities?.includes(filters.community)) parts.push(communityName[filters.community]);
  if (filters.city && p.city) parts.push("in " + p.city);
  if (filters.interest && p.interests?.includes(filters.interest)) parts.push("likes " + filters.interest.toLowerCase());
  if (parts.length) return "Matches: " + parts.join(" · ");
  if (p.relation === "connection") return "Connected";
  const shared = p.communities?.find((c) => me.profile.communities.includes(c));
  if (shared) return "You're both in " + communityName[shared];
  const interest = p.interests?.find((i) => me.profile.interests.includes(i));
  if (interest) return "You both like " + interest.toLowerCase();
  return [p.headline, p.city].filter(Boolean).join(" · ");
}

async function Members({ v, params }: { v: Viewer; params: Params }) {
  let query = v.supabase.from("people").select(personFields).neq("id", v.id).order("full_name").limit(200);
  if (params.community && communityName[params.community]) query = query.contains("communities", [params.community]);
  if (params.interest && (interests as readonly string[]).includes(params.interest)) query = query.contains("interests", [params.interest]);
  const city = params.city?.replace(/[^\p{L}\p{N} .'-]/gu, "").slice(0, 60);
  if (city) query = query.ilike("city", `%${city}%`);
  const { data } = await query;
  const list = data ?? [];
  const avatars = await signed(v, "avatars", list.map((p) => p.avatar_path));
  return (
    <>
      <form className="card stack" method="get" action="/app/network" style={{ marginBottom: 16 }}>
        <input type="hidden" name="view" value="members" />
        <div className="grid2">
          <label className="field">
            <span>Community</span>
            <select name="community" defaultValue={params.community ?? ""}>
              <option value="">Any</option>
              {communities.map(([key, label, options]) => (
                <optgroup key={key} label={label}>
                  {options.map(([slug, name]) => (
                    <option key={slug} value={slug}>{name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Interest</span>
            <select name="interest" defaultValue={params.interest ?? ""}>
              <option value="">Any</option>
              {interests.map((i) => <option key={i}>{i}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span>City</span>
          <input name="city" defaultValue={city} maxLength={60} placeholder="Any city" enterKeyHint="search" />
        </label>
        <button className="btn primary">Show members</button>
      </form>
      {list.length ? (
        <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
          {list.map((p) => (
            <li key={p.id}>
              <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} sub={reason(p, v, params)} avatar={avatars.get(p.avatar_path ?? "")} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="people" title="No members here yet">
          {params.community || params.interest || city ? "Nobody you can see matches these filters." : "Members who choose to be found appear here."}
        </Empty>
      )}
      <p className="list-foot">In alphabetical order. Nobody is scored or ranked.</p>
    </>
  );
}

async function Requests({ v }: { v: Viewer }) {
  const [{ data: incoming }, { data: outgoing }, { data: inbox }] = await Promise.all([
    v.supabase.from("connections").select("requester, note, created_at").eq("addressee", v.id).eq("status", "pending").order("created_at", { ascending: false }),
    v.supabase.from("connections").select("addressee, created_at").eq("requester", v.id).eq("status", "pending").order("created_at", { ascending: false }),
    v.supabase.rpc("inbox"),
  ]);
  const messageRequests = (inbox ?? []).filter((c) => c.state === "request_in");
  const who = await people(v, [...(incoming ?? []).map((r) => r.requester), ...(outgoing ?? []).map((r) => r.addressee), ...messageRequests.map((c) => c.other)]);
  const shown = (incoming ?? []).filter((r) => who.has(r.requester));
  return (
    <>
      <p className="list-label">Want to connect</p>
      {shown.length ? (
        <ul className="list">
          {shown.map((r) => {
            const p = who.get(r.requester)!;
            return (
              <li key={r.requester} className="row" style={{ flexWrap: "wrap" }}>
                <a href={"/app/people/" + p.handle} style={{ display: "flex", gap: 12, alignItems: "center", flex: 1, minWidth: 200 }}>
                  <span className="grow">
                    <span className="name" style={{ display: "block" }}>{displayName(p)}</span>
                    <span className="sub" style={{ display: "block" }}>{r.note || [p.headline, p.city].filter(Boolean).join(" · ")}</span>
                  </span>
                </a>
                <span className="btn-row">
                  <ActionButton className="btn primary small" action={answerConnection.bind(null, r.requester, true)}>Accept</ActionButton>
                  <ActionButton className="btn small" action={answerConnection.bind(null, r.requester, false)}>Decline</ActionButton>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="card secondary">No one is waiting for an answer.</p>
      )}
      {messageRequests.length > 0 && (
        <>
          <p className="list-label">Message requests</p>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {messageRequests.filter((c) => who.has(c.other)).map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id}>
                  <PersonRow href={"/app/messages/" + c.conversation_id} name={displayName(p)} sub="Wants to send you a message" avatar={p.avatar} />
                </li>
              );
            })}
          </ul>
        </>
      )}
      {(outgoing ?? []).length > 0 && (
        <>
          <p className="list-label">You asked</p>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {(outgoing ?? []).filter((r) => who.has(r.addressee)).map((r) => {
              const p = who.get(r.addressee)!;
              return (
                <li key={r.addressee}>
                  <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} sub={"Requested " + ago(r.created_at).toLowerCase()} avatar={p.avatar} />
                </li>
              );
            })}
          </ul>
          <p className="list-foot">They aren't told when you withdraw a request, and you aren't told if they decline.</p>
        </>
      )}
    </>
  );
}
