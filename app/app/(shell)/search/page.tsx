import Link from "next/link";
import type { Metadata } from "next";
import { Empty, Head, PersonRow } from "@/components/app/blocks";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { displayName, people, verifiedOf, when } from "@/lib/server/data";
import { communities } from "@/lib/platform";
import { Remember, SearchBox } from "@/components/app/search-box";

export const metadata: Metadata = { title: "Search" };

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string; in?: string }> }) {
  const v = await requireMember("/app/search");
  const params = await searchParams;
  const raw = (params.q ?? "").trim().slice(0, 60);
  const scope = params.in === "members" || params.in === "gatherings" ? params.in : "all";
  // Only characters that can't change the meaning of a PostgREST filter.
  const term = raw.replace(/[^\p{L}\p{N} @._'-]/gu, "").trim();
  const none = Promise.resolve({ data: null });
  const [{ data: found }, { data: gatherings }] = await Promise.all([
    term && v.settings.discovery && scope !== "gatherings" ? v.supabase.rpc("find_people", { words: term }) : none,
    term && v.settings.gatherings && !term.startsWith("@") && scope !== "members"
      ? v.supabase.from("gatherings").select("id, title, starts_at, area").eq("status", "published").gt("ends_at", new Date().toISOString()).ilike("title", `%${term}%`).order("starts_at").limit(10)
      : none,
    term ? v.supabase.rpc("note_activity", { what: "search" }) : null,
  ]);
  const who = await people(v, (found ?? []).map((p) => p.id));
  const members = (found ?? []).slice(0, 30).flatMap((p) => who.get(p.id) ?? []);
  return (
    <div className="page">
      <Head title="Search" />
      <SearchBox initial={raw} scope={scope} me={v.id} />
      {term && (
        <nav className="segmented" aria-label="Show" style={{ marginTop: 8 }}>
          {(["all", "members", "gatherings"] as const).map((k) => (
            <Link key={k} replace scroll={false} href={"/app/search?q=" + encodeURIComponent(raw) + (k === "all" ? "" : "&in=" + k)} aria-current={scope === k ? "page" : undefined}>
              {k === "all" ? "All" : k === "members" ? "Members" : "Gatherings"}
            </Link>
          ))}
        </nav>
      )}
      {term && <Remember term={raw} me={v.id} />}
      {!term && (
        <>
          <p className="list-label" style={{ marginTop: 20 }}>Browse communities</p>
          {communities.map(([key, label, list]) => (
            <div key={key} style={{ marginBottom: 14 }}>
              <p className="footnote" style={{ margin: "0 4px 8px" }}>{label}</p>
              <div className="chips">
                {list.map(([slug, name]) => <Link key={slug} className="chip tag" style={{ minHeight: 38, display: "inline-flex", alignItems: "center" }} href={"/app/network/members?community=" + slug}>{name}</Link>)}
              </div>
            </div>
          ))}
          <p className="footnote">Search for a name, @username, profession, city, interest or gathering.</p>
        </>
      )}
      {term && (
        <div className="results">
          {members.length > 0 && (
            <>
              <p className="list-label">Members</p>
              <ul className="list flat" style={{ "--inset": "72px" } as React.CSSProperties}>
                {members.map((p) => (
                  <li key={p.id}>
                    <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} sub={["@" + p.handle, p.headline, p.city].filter(Boolean).join(" · ")} avatar={p.avatar} designation={p.designation} verified={verifiedOf(p)} />
                  </li>
                ))}
              </ul>
              {found!.length > 30 && <p className="list-foot"><Link className="link" href={"/app/network/members?q=" + encodeURIComponent(term)}>All results</Link></p>}
            </>
          )}
          {!!gatherings?.length && (
            <>
              <p className="list-label">Gatherings</p>
              <ul className="list">
                {gatherings.map((g) => (
                  <li key={g.id}><Link className="row" href={"/app/gatherings/" + g.id}><span className="grow"><span className="name serif" style={{ display: "block", fontSize: 17, fontWeight: 400 }}>{g.title}</span><span className="sub" style={{ display: "block" }}>{[when(g.starts_at), g.area].filter(Boolean).join(" · ")}</span></span><span className="chev"><Icon name="chevron" /></span></Link></li>
                ))}
              </ul>
            </>
          )}
          {!members.length && !gatherings?.length && <Empty icon="search" title="No results">Nothing here matches “{raw}”.</Empty>}
        </div>
      )}
    </div>
  );
}
