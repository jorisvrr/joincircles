"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Avatar } from "./avatar";
import { Icon, type IconName } from "./icons";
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
const LAST = "circles.tabs";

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
  const active = (t: Tab) => (pressed ? pressed === t.href : t.owns.test(path));
  const go = (t: Tab) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (t.owns.test(path)) {
      if (path === t.href) { e.preventDefault(); top(); }
      else setPressed(t.href); // deeper inside: back to the tab's start
      return;
    }
    setPressed(t.href);
    const remembered = last.current[t.href];
    if (remembered && remembered !== t.href && t.owns.test(remembered)) {
      e.preventDefault();
      router.push(remembered);
    }
  };
  return { path, active, go, setPressed };
}

export function TabBar() {
  const live = useLive();
  const { active, go } = useTabs();
  return (
    <nav className="tabbar" aria-label="Circles">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} prefetch onClick={go(t)} aria-current={active(t) ? "page" : undefined}>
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
  const { path, active, go } = useTabs();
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
  const here = (t: Tab) => (t.href === "/app/today" ? /^\/app\/(today|announcements)(\/|$)/.test(path) : active(t));
  return (
    <nav className="sidebar" aria-label="Circles">
      <Link className="wordmark" href="/app/today">
        circles{beta && <small className="beta">Beta</small>}
      </Link>
      {main.map((t) => (
        <Link key={t.href} className="nav" href={t.href} prefetch onClick={go(t)} aria-current={here(t) ? "page" : undefined}>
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
      <Link className="nav me" href="/app/account" prefetch onClick={go(tabs[4])} aria-current={active(tabs[4]) ? "page" : undefined}>
        <Avatar name={name} src={avatar} size={32} />
        <span className="grow">
          <span className="name">{name}</span>
          {handle && <span className="sub">@{handle}</span>}
        </span>
      </Link>
    </nav>
  );
}
