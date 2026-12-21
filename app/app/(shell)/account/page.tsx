import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { Icon, type IconName } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { signOut, signOutEverywhere } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Account" };
const since = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

export default async function Account({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const v = await requireMember("/app/account");
  const { password } = await searchParams;
  const avatar = await signed(v, "avatars", [v.profile.avatar_path]);
  const rows: [string, string, IconName][] = [
    ["/app/people/" + v.profile.handle, "View profile", "people"],
    ["/app/account/profile", "Edit profile", "settings"],
    ["/app/account/privacy", "Profile privacy", "hand"],
    ["/app/account/settings", "Notifications and messages", "bell"],
    ["/app/account/blocked", "Blocked members", "lock"],
    ["/app/account/install", "Add Circles to your Home Screen", "plus"],
  ];
  return (
    <div className="page">
      <Head title="Account" back={{ href: "/app/today", label: "Today" }} />
      {password && <p className="notice success">Your password has been changed.</p>}
      <section className="card" style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <Avatar name={v.profile.full_name} src={avatar.get(v.profile.avatar_path ?? "")} size={64} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h2 className="title3">{v.profile.full_name}</h2>
          <p className="secondary" style={{ margin: "2px 0" }}>@{v.profile.handle}</p>
          <p className="footnote" style={{ margin: 0 }}>
            Membership {String(v.member.number).padStart(6, "0")}
            {v.member.joined_at ? " · since " + since.format(new Date(v.member.joined_at)) : ""}
          </p>
        </div>
        {v.member.designation === "founder" && <span className="pill accent">Founder</span>}
      </section>
      <ul className="list section" style={{ "--inset": "52px" } as React.CSSProperties}>
        {rows.map(([href, label, icon]) => (
          <li key={href}>
            <a className="row" href={href}>
              <span style={{ color: "var(--accent)", width: 24, height: 24 }}><Icon name={icon} /></span>
              <span className="grow">{label}</span>
              <span className="chev"><Icon name="chevron" /></span>
            </a>
          </li>
        ))}
      </ul>
      <ul className="list section">
        <li><a className="row" href="/app/forgot">Change password</a></li>
        <li><form action={signOut}><button className="row">Sign out</button></form></li>
        <li><form action={signOutEverywhere}><button className="row">Sign out on all devices</button></form></li>
        <li><a className="row" href="/app/account/delete" style={{ color: "var(--danger)" }}>Delete account</a></li>
      </ul>
      <p className="list-foot">Signed in as {v.email}. <a className="link" href="/privacy">How Circles uses your information</a></p>
    </div>
  );
}
