import type { Metadata } from "next";
import { Empty, Head, PersonRow } from "@/components/app/blocks";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { displayName, personFields, signed, when } from "@/lib/server/data";
import { communities } from "@/lib/platform";

export const metadata: Metadata = { title: "Search" };

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const v = await requireMember("/app/search");
  const raw = ((await searchParams).q ?? "").trim().slice(0, 60);
  // Only characters that can't change the meaning of a PostgREST filter.
  const q = raw.replace(/[^\p{L}\p{N} @._'-]/gu, "").trim();
  const handles = q.startsWith("@");
  const term = q.replace(/^@/, "");
  let people: Awaited<ReturnType<typeof run>>["people"] = [];
  let gatherings: { id: string; title: string; starts_at: string; area: string }[] = [];
  async function run() {
    const like = `%${term}%`;
    const [p, g] = await Promise.all([
      handles
        ? v.supabase.from("people").select(personFields).ilike("handle", like).order("handle").limit(30)
        : v.supabase.from("people").select(personFields).or(`full_name.ilike.${like},handle.ilike.${like},headline.ilike.${like},company.ilike.${like},industry.ilike.${like},city.ilike.${like}`).order("full_name").limit(30),
      handles
        ? Promise.resolve({ data: [] })
        : v.supabase.from("gatherings").select("id, title, starts_at, area").eq("status", "published").gt("ends_at", new Date().toISOString()).ilike("title", like).order("starts_at").limit(10),
    ]);
    return { people: p.data ?? [], gatherings: (g.data ?? []) as typeof gatherings };
  }
  if (term) ({ people, gatherings } = await run());
  const avatars = await signed(v, "avatars", people.map((p) => p.avatar_path));
  return (
    <div className="page">
      <Head title="Search" />
      <form method="get" action="/app/search" role="search" style={{ marginBottom: 20 }}>
        <label className="field">
          <span className="sr-only">Search members and gatherings</span>
          <input name="q" type="search" defaultValue={raw} placeholder="Names, @handles, work, cities" enterKeyHint="search" autoCapitalize="none" autoComplete="off" />
        </label>
      </form>
      {!term && (
        <>
          <p className="list-label">Browse communities</p>
          {communities.map(([key, label, list]) => (
            <div key={key} style={{ marginBottom: 14 }}>
              <p className="footnote" style={{ margin: "0 4px 8px" }}>{label}</p>
              <div className="chips">
                {list.map(([slug, name]) => <a key={slug} className="chip tag" style={{ minHeight: 38, display: "inline-flex", alignItems: "center" }} href={"/app/network?view=members&community=" + slug}>{name}</a>)}
              </div>
            </div>
          ))}
          <p className="footnote">Start with @ to search handles only.</p>
        </>
      )}
      {term && (
        <>
          {people.length > 0 && (
            <>
              <p className="list-label">Members</p>
              <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
                {people.map((p) => (
                  <li key={p.id}>
                    <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} sub={["@" + p.handle, p.headline, p.city].filter(Boolean).join(" · ")} avatar={avatars.get(p.avatar_path ?? "")} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {gatherings.length > 0 && (
            <>
              <p className="list-label">Gatherings</p>
              <ul className="list">
                {gatherings.map((g) => (
                  <li key={g.id}><a className="row" href={"/app/gatherings/" + g.id}><span className="grow"><span className="name serif" style={{ display: "block", fontSize: 19, fontWeight: 400 }}>{g.title}</span><span className="sub" style={{ display: "block" }}>{[when(g.starts_at), g.area].filter(Boolean).join(" · ")}</span></span><span className="chev"><Icon name="chevron" /></span></a></li>
                ))}
              </ul>
            </>
          )}
          {!people.length && !gatherings.length && <Empty icon="search" title="No results">Nothing you can see matches “{raw}”. Hidden profiles and sections never appear in search.</Empty>}
        </>
      )}
    </div>
  );
}
