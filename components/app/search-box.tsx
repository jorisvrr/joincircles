"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "./icons";

const KEY = "circles.searches";

/**
 * Search as you type. Each pause asks the server once; a newer question always replaces an older
 * one, so a slow answer can never overwrite a newer one. Recent searches stay on this device only.
 */
export function SearchBox({ initial, scope, me }: { initial: string; scope: string; me: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, start] = useTransition();
  const [recent, setRecent] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const key = KEY + "." + me;
  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch {}
  }, [key]);
  const remember = (term: string) => {
    if (term.length < 2) return;
    const next = [term, ...recent.filter((r) => r.toLowerCase() !== term.toLowerCase())].slice(0, 6);
    setRecent(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
  };
  const go = (term: string, now = false) => {
    clearTimeout(timer.current);
    const run = () => {
      const q = new URLSearchParams({ ...(term ? { q: term } : {}), ...(scope !== "all" && term ? { in: scope } : {}) }).toString();
      start(() => router.replace("/app/search" + (q ? "?" + q : ""), { scroll: false }));
    };
    if (now) run();
    else timer.current = setTimeout(run, 220);
  };
  return (
    <>
      <form
        method="get"
        action="/app/search"
        role="search"
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          remember(value.trim());
          go(value.trim(), true);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <label className="filter" style={{ margin: 0 }}>
          <span className="sr-only">Search members and gatherings</span>
          <Icon name="search" />
          <input
            name="q"
            type="search"
            value={value}
            placeholder="Names, @handles, work, cities"
            enterKeyHint="search"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            aria-busy={pending}
            onChange={(e) => {
              setValue(e.target.value);
              go(e.target.value.trim());
            }}
          />
        </label>
      </form>
      {!value.trim() && recent.length > 0 && (
        <section className="recent" aria-labelledby="recent">
          <div className="section-head">
            <h2 id="recent">Recent</h2>
            <button type="button" className="link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => { setRecent([]); localStorage.removeItem(key); }}>Clear</button>
          </div>
          <ul className="list flat">
            {recent.map((r) => (
              <li key={r}>
                <Link className="row" href={"/app/search?q=" + encodeURIComponent(r)} onClick={() => setValue(r)}>
                  <Icon name="search" />
                  <span className="grow">{r}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Remembers a search once its results have been opened. */
export function Remember({ term, me }: { term: string; me: string }) {
  useEffect(() => {
    if (term.length < 2) return;
    const key = KEY + "." + me;
    try {
      const list: string[] = JSON.parse(localStorage.getItem(key) ?? "[]");
      localStorage.setItem(key, JSON.stringify([term, ...list.filter((r) => r.toLowerCase() !== term.toLowerCase())].slice(0, 6)));
    } catch {}
  }, [term, me]);
  return null;
}
