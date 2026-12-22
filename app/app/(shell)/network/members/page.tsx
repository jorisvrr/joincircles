import Link from "next/link";
import type { Metadata } from "next";
import { Empty, PersonRow } from "@/components/app/blocks";
import { Icon } from "@/components/app/icons";
import { NetworkHead } from "@/components/app/network-head";
import { requireMember, type Viewer } from "@/lib/server/viewer";
import { common, displayName, people, verifiedOf, type Person } from "@/lib/server/data";
import { communities, communityName, industries, interests } from "@/lib/platform";
import { countries, type CountryCode } from "@/lib/countries";

export const metadata: Metadata = { title: "Members" };

const keys = ["q", "community", "interest", "industry", "country", "city", "mutual", "after", "from"] as const;
type Filters = Partial<Record<(typeof keys)[number], string>>;
const quick = ["founders", "entrepreneurs", "creatives", "designers", "developers", "investors", "operators", "artists"];

/** The search, the filter that matches, or otherwise what the two of them share. */
function why(p: Person, mutual: number, v: Viewer) {
  if (p.relation === "connection") return ["Connected", p.headline, p.city].filter(Boolean).join(" · ");
  const [first] = common({
    mutual,
    communities: p.communities?.filter((c) => v.profile.communities.includes(c)),
    interests: p.interests?.filter((i) => v.profile.interests.includes(i)),
  });
  return [p.headline, p.city, first].filter(Boolean).join(" · ");
}

export default async function Members({ searchParams }: { searchParams: Promise<Filters> }) {
  const v = await requireMember("/app/network/members");
  const params = await searchParams;
  const f = Object.fromEntries(keys.map((k) => [k, typeof params[k] === "string" ? params[k].trim().slice(0, 100) : ""])) as Record<(typeof keys)[number], string>;
  if (!(f.community in communityName)) f.community = "";
  if (!(interests as readonly string[]).includes(f.interest)) f.interest = "";
  if (!(industries as readonly string[]).includes(f.industry)) f.industry = "";
  if (!(f.country in countries)) f.country = "";
  const from = /^[0-9a-f-]{36}$/.test(f.from) ? f.from : undefined;
  const link = (change: Filters) => {
    const query = new URLSearchParams(Object.entries({ ...f, after: "", from: "", ...change }).filter(([, value]) => value)).toString();
    return "/app/network/members" + (query && "?" + query);
  };
  const chosen = [f.interest, f.industry, f.country, f.city, f.mutual].filter(Boolean).length;
  const filtered = chosen > 0 || !!f.q || !!f.community;
  if (!v.settings.discovery)
    return (
      <div className="page">
        <NetworkHead v={v} view="members" />
        <Empty icon="people" title="Resting for a moment">The directory is switched off just now. Your connections and conversations are still here.</Empty>
      </div>
    );
  const [{ data, error }] = await Promise.all([
    v.supabase.rpc("find_people", {
      words: f.q, in_community: f.community, with_interest: f.interest, in_industry: f.industry, in_country: f.country,
      in_city: f.city, with_mutual: !!f.mutual, after_name: f.after, after_id: from,
    }),
    filtered && !from ? v.supabase.rpc("note_activity", { what: "search" }) : null,
  ]);
  if (error) throw new Error("directory.unavailable");
  const found = data.slice(0, 30);
  const who = await people(v, found.map((p) => p.id));
  const list = found.flatMap(({ id, mutual }) => {
    const p = who.get(id);
    return p ? [{ p, mutual }] : [];
  });
  const last = list.at(-1)?.p;
  return (
    <div className="page">
      <NetworkHead v={v} view="members" />
      <form method="get" action="/app/network/members" role="search">
        <label className="field">
          <span className="sr-only">Search members</span>
          <input name="q" type="search" defaultValue={f.q} maxLength={100} placeholder="Name, work, city or interest" enterKeyHint="search" autoCapitalize="none" autoComplete="off" autoCorrect="off" />
        </label>
        {f.community && <input type="hidden" name="community" value={f.community} />}
        <details className="filters" open={chosen > 0} style={{ margin: "12px 0 14px" }}>
          <summary className="btn small">
            <Icon name="filter" />
            Filters{chosen ? ` (${chosen})` : ""}
          </summary>
          <div className="card stack">
            <div className="grid2">
              <label className="field">
                <span>Country</span>
                <select name="country" defaultValue={f.country}>
                  <option value="">Anywhere</option>
                  {(Object.keys(countries) as CountryCode[]).map((c) => <option key={c} value={c}>{countries[c]}</option>)}
                </select>
              </label>
              <label className="field">
                <span>City</span>
                <input name="city" defaultValue={f.city} maxLength={100} placeholder="Any city" autoComplete="off" />
              </label>
              <label className="field">
                <span>Industry</span>
                <select name="industry" defaultValue={f.industry}>
                  <option value="">Any</option>
                  {industries.map((i) => <option key={i}>{i}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Interest</span>
                <select name="interest" defaultValue={f.interest}>
                  <option value="">Any</option>
                  {interests.map((i) => <option key={i}>{i}</option>)}
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="mutual" value="1" defaultChecked={!!f.mutual} />
              <span>Only members we both know someone in common with</span>
            </label>
            <div className="btn-row">
              <button className="btn primary small">Show members</button>
              {filtered && <Link className="btn small" href="/app/network/members">Clear</Link>}
            </div>
          </div>
        </details>
      </form>
      <nav className="chips scroll" aria-label="Communities">
        <Link className="chip tag" href={link({ community: "" })} aria-current={!f.community ? "page" : undefined}>Everyone</Link>
        {[...new Set([...(f.community ? [f.community] : []), ...quick, ...communities.flatMap(([, , l]) => l.map(([slug]) => slug as string))])].map((slug) => (
          <Link key={slug} className="chip tag" href={link({ community: slug })} aria-current={f.community === slug ? "page" : undefined}>{communityName[slug]}</Link>
        ))}
      </nav>
      {list.length ? (
        <>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {list.map(({ p, mutual }) => (
              <li key={p.id}>
                <PersonRow href={"/app/people/" + p.handle} name={displayName(p)} sub={why(p, mutual, v)} avatar={p.avatar} designation={p.designation} verified={verifiedOf(p)} />
              </li>
            ))}
          </ul>
          <p className="list-foot">In alphabetical order. Nobody is ranked.</p>
          {data.length > 30 && last && (
            <p style={{ textAlign: "center" }}>
              <Link className="btn" href={link({ after: last.full_name ?? "", from: last.id! })}>More members</Link>
            </p>
          )}
        </>
      ) : (
        <Empty icon="people" title={filtered ? "No one found" : "No other members yet"}>
          {filtered ? "Try fewer filters or another word. Members only appear for what they've chosen to show." : "Members appear here as they join."}
        </Empty>
      )}
    </div>
  );
}
