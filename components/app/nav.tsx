"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { useLive } from "./live";

const tabs: [string, string, IconName][] = [
  ["/app/today", "Today", "today"],
  ["/app/concierge", "Concierge", "concierge"],
  ["/app/plans", "Plans", "plans"],
  ["/app/network", "Network", "network"],
  ["/app/search", "Search", "search"],
];
const current = (path: string, href: string) =>
  path === href || path.startsWith(href + "/") ||
  (href === "/app/network" && /^\/app\/(people|posts|gatherings|messages)(\/|$)/.test(path));

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Circles">
      {tabs.map(([href, label, icon]) => (
        <Link key={href} href={href} aria-current={current(path, href) ? "page" : undefined}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** `beta` shows a quiet word beside the name while Circles is with its first members. */
export function Sidebar({ beta }: { beta: boolean }) {
  const path = usePathname();
  const live = useLive();
  const extra: [string, string, IconName, boolean][] = [
    ["/app/messages", "Messages", "messages", !!live?.messages],
    ["/app/notifications", "Notifications", "bell", !!live?.notifications],
    ["/app/account", "Account", "people", false],
  ];
  return (
    <nav className="sidebar" aria-label="Circles">
      <span className="wordmark">
        circles{beta && <small className="beta">Beta</small>}
      </span>
      {tabs.map(([href, label, icon]) => (
        <Link key={href} className="nav" href={href} aria-current={current(path, href) && !path.startsWith("/app/messages") ? "page" : undefined}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
      <span className="divider" />
      {extra.map(([href, label, icon, dot]) => (
        <Link key={href} className="nav" href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
          <Icon name={icon} />
          {label}
          {dot && <span className="unread" style={{ minWidth: 10, height: 10, padding: 0, marginLeft: "auto" }} aria-label="new" />}
        </Link>
      ))}
    </nav>
  );
}
