"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "./avatar";
import { Marks, type Designation } from "./blocks";

type Context = {
  gatherings: { id: string; title: string; starts_at: string; area: string | null }[];
  people: { handle: string; name: string; headline: string | null; avatar: string | null; designation: Designation; verified: boolean }[];
};

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const wide = "(min-width: 1200px)";

/**
 * The right-hand column beside the network on a wide screen. Fetched only when there is room for
 * it, and shown only when it has something to say.
 */
export function ContextColumn() {
  const [data, setData] = useState<Context | null>(null);
  useEffect(() => {
    const query = matchMedia(wide);
    let asked = false;
    const load = () => {
      if (!query.matches || asked) return;
      asked = true;
      fetch("/app/context", { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Context | null) => d && setData(d))
        .catch(() => {});
    };
    load();
    query.addEventListener("change", load);
    return () => query.removeEventListener("change", load);
  }, []);
  if (!data || (!data.gatherings.length && !data.people.length)) return null;
  return (
    <aside className="context-column" aria-label="More for you">
      {data.gatherings.length > 0 && (
        <section>
          <div className="section-head"><h2>Coming up</h2><Link href="/app/gatherings">See all</Link></div>
          <ul className="context-list">
            {data.gatherings.map((g) => (
              <li key={g.id}>
                <Link href={"/app/gatherings/" + g.id}>
                  <b>{g.title}</b>
                  <span>{[day.format(new Date(g.starts_at)), g.area].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.people.length > 0 && (
        <section>
          <div className="section-head"><h2>You may like to know</h2></div>
          <ul className="context-list">
            {data.people.map((p) => (
              <li key={p.handle}>
                <Link href={"/app/people/" + p.handle} className="person">
                  <Avatar name={p.name} src={p.avatar} size={36} />
                  <span>
                    <span className="who"><b className="text">{p.name}</b><Marks designation={p.designation} verified={p.verified} /></span>
                    {p.headline && <span>{p.headline}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
