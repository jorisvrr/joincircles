"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Avatar } from "./avatar";
import { Icon, type IconName } from "./icons";
import { Orbit } from "@/components/brand";
import { useLive } from "./live";

type Tab = { href: string; label: string; icon: IconName; owns: RegExp };

/* The five places a member goes every day. Everything else is one step inside one of them. */
const tabs: Tab[] = [
  { href: "/app/today", label: "Today", icon: "today", owns: /^\/app\/(today|announcements|notifications|gatherings|plans|concierge)(\/|$)/ },
  { href: "/app/network", label: "Network", icon: "network", owns: /^\/app\/(network|people|posts)(\/|$)/ },
  { href: "/app/search", label: "Search", icon: "search", owns: /^\/app\/search(\/|$)/ },
  { href: "/app/messages", label: "Messages", icon: "messages", owns: /^\/app\/messages(\/|$)/ },
  { href: "/app/account", label: "Account", icon: "people", owns: /^\/app\/account(\/|$)/ },
];
const tabOf = (path: string) => tabs.find((t) => t.owns.test(path));
const todayOnly = /^\/app\/(today|announcements)(\/|$)/;
const LAST = "circles.tabs";

/*
 * The tab bar's destinations, loaded in full once the page has settled and again whenever Circles
 * comes back to the front, so a tab opens at once. Each costs a handful of small requests; the rest
 * (gatherings, plans, profiles) load on hover or press instead.
 */
const likely = ["/app/today", "/app/network", "/app/search", "/app/messages", "/app/account"];
let warmed = 0;

const top = () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });

/**
 * Lights the pressed place at once, before the page arrives, and remembers where each tab was
 * left, the way an app does. Pressing the tab you are on goes to its start, then to the top.
 */
function useTabs() {
  const path = usePathname();
  const router = useRouter();
  const [pressed, setPressed] = useState<string | null>(null);
  const last = useRef<Record<string, string>>({});
  useEffect(() => {
    try { last.current = JSON.parse(sessionStorage.getItem(LAST) ?? "{}"); } catch {}
  }, []);
  useEffect(() => {
    setPressed(null);
    const tab = tabOf(path);
    if (!tab) return;
    last.current[tab.href] = path;
    try { sessionStorage.setItem(LAST, JSON.stringify(last.current)); } catch {}
  }, [path]);
  useEffect(() => {
    // One schedule for the whole page, however many navigations render this.
    const warm = () => {
      if (document.visibilityState !== "visible" || Date.now() - warmed < 25_000) return;
      warmed = Date.now();
      // On a wide screen Notifications is one of the side bar's main places, so it is loaded too.
      const places = matchMedia("(min-width: 960px)").matches ? [...likely, "/app/notifications"] : likely;
      for (const href of places) if (!location.pathname.startsWith(href)) router.prefetch(href, { kind: "full" });
    };
    const idle = (fn: () => void) =>
      "requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500);
    const id = idle(warm);
    const back = () => document.visibilityState === "visible" && idle(warm);
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      if ("cancelIdleCallback" in window) cancelIdleCallback(id as number);
      else clearTimeout(id as ReturnType<typeof setTimeout>);
    };
  }, [router]);
  /** A finger landing or a pointer arriving is a good sign: start loading the whole page now. */
  const intent = (href: string) => () => router.prefetch(href, { kind: "full" });
  const active = (t: Tab) => (pressed ? pressed === t.href : t.owns.test(path));
  /* `owns`: what counts as inside this place. The side bar lists Notifications, Gatherings, Plans and
     Concierge on their own, so there Today owns only itself and never sends someone back to them. */
  const go = (t: Tab, owns = t.owns) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (owns.test(path)) {
      if (path === t.href) { e.preventDefault(); top(); }
      else setPressed(t.href); // deeper inside: back to the tab's start
      return;
    }
    setPressed(t.href);
    const remembered = last.current[t.href];
    if (remembered && remembered !== t.href && owns.test(remembered)) {
      e.preventDefault();
      router.push(remembered);
    }
  };
  return { path, active, go, setPressed, intent };
}

export function TabBar() {
  const live = useLive();
  const { active, go, intent } = useTabs();
  return (
    <nav className="tabbar" aria-label="Circles">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} onPointerDown={intent(t.href)} onClick={go(t)} aria-current={active(t) ? "page" : undefined}>
          <span className="icon">
            <Icon name={t.icon} solid={false} />
            {t.href === "/app/messages" && live?.messages && <i className="tab-dot" aria-label="new" />}
          </span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

type More = { href: string; label: string; icon: IconName; soon?: boolean };

/** From 960 px: the same places, the ones a step inside, and a way to write something. */
export function Sidebar({ beta, name, avatar, handle, concierge }: { beta: boolean; name: string; avatar?: string; handle: string | null; concierge: boolean }) {
  const live = useLive();
  const { path, active, go, intent } = useTabs();
  const main: (Tab & { dot?: boolean })[] = [
    tabs[0],
    tabs[1],
    tabs[2],
    { ...tabs[3], dot: !!live?.messages },
    { href: "/app/notifications", label: "Notifications", icon: "bell", owns: /^\/app\/notifications(\/|$)/, dot: !!live?.notifications },
  ];
  const more: More[] = [
    { href: "/app/gatherings", label: "Gatherings", icon: "calendar" },
    { href: "/app/plans", label: "Plans", icon: "plans" },
    { href: "/app/concierge", label: "Concierge", icon: "concierge", soon: !concierge },
  ];
  const own = (t: Tab) => (t.href === "/app/today" ? todayOnly : t.owns);
  const here = (t: Tab) => (t.href === "/app/today" ? todayOnly.test(path) : active(t));
  return (
    <nav className="sidebar" aria-label="Circles">
      <div className="brand-row">
        <Link className="brand-mark" href="/app/today" aria-label="Circles, go to Today" onPointerEnter={intent("/app/today")} onClick={go(tabs[0], todayOnly)}>
          <Orbit />
        </Link>
        {beta && <small className="beta">Beta</small>}
      </div>
      {main.map((t) => (
        <Link key={t.href} className="nav" href={t.href} onPointerEnter={intent(t.href)} onPointerDown={intent(t.href)} onClick={go(t, own(t))} aria-current={here(t) ? "page" : undefined}>
          <Icon name={t.icon} />
          {t.label}
          {t.dot && <span className="dot" aria-label="new" />}
        </Link>
      ))}
      <span className="divider" />
      {more.map((m) => (
        <Link key={m.href} className="nav quiet" href={m.href} aria-current={path.startsWith(m.href) ? "page" : undefined}>
          <Icon name={m.icon} />
          {m.label}
          {m.soon && <small className="later">Soon</small>}
        </Link>
      ))}
      <Link className="btn primary create" href="/app/network?compose=1">
        <Icon name="compose" />
        Create
      </Link>
      <span className="spacer" />
      <Link className="nav me" href="/app/account" onPointerEnter={intent("/app/account")} onClick={go(tabs[4])} aria-current={active(tabs[4]) ? "page" : undefined}>
        <Avatar name={name} src={avatar} size={32} />
        <span className="grow">
          <span className="name">{name}</span>
          {handle && <span className="sub">@{handle}</span>}
        </span>
      </Link>
    </nav>
  );
}
