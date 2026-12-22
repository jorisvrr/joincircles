import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { Icon, type IconName } from "@/components/app/icons";
import { MemberCard } from "@/components/app/member-card";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";
import { signOut, signOutEverywhere } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Account" };

function Rows({ rows }: { rows: [href: string, label: string, icon: IconName][] }) {
  return (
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
  );
}

export default async function Account() {
  const v = await requireMember("/app/account");
  const p = v.profile;
  const avatar = await signed(v, "avatars", [p.avatar_path]);
  return (
    <div className="page">
      <Head title="Account" back={{ href: "/app/today", label: "Today", top: true }} />
      <MemberCard name={p.full_name} city={p.city} number={v.member.number} founder={v.member.designation === "founder"} since={v.member.joined_at} />
      <ul className="list section">
        <li>
          <a className="row" href={"/app/people/" + p.handle}>
            <Avatar name={p.full_name} src={avatar.get(p.avatar_path ?? "")} size={52} />
            <span className="grow">
              <span className="name" style={{ display: "block" }}>{p.full_name}</span>
              <span className="sub" style={{ display: "block" }}>@{p.handle} · See your profile</span>
            </span>
            <span className="chev"><Icon name="chevron" /></span>
          </a>
        </li>
      </ul>
      <Rows
        rows={[
          ["/app/account/profile", "Edit profile", "people"],
          ["/app/account/privacy", "Profile privacy", "hand"],
          ["/app/account/settings", "Notifications and messages", "bell"],
          ["/app/network?show=saved", "Saved posts", "bookmark"],
          ["/app/account/blocked", "Blocked members", "lock"],
        ]}
      />
      <Rows
        rows={[
          ["/app/account/feedback", "Give feedback", "messages"],
          ["/app/account/install", "Add Circles to your Home Screen", "plus"],
        ]}
      />
      <ul className="list section">
        <li><a className="row" href="/app/account/password">Change password</a></li>
        <li><a className="row" href="/app/account/export" download>Download your information</a></li>
        <li><form action={signOut}><button className="row">Sign out</button></form></li>
        <li><form action={signOutEverywhere}><button className="row">Sign out on all devices</button></form></li>
        <li><a className="row" href="/app/account/delete" style={{ color: "var(--danger)" }}>Delete account</a></li>
      </ul>
      <p className="list-foot">
        Signed in as {v.email}. <a className="link" href="/app/rules">House rules</a> · <a className="link" href="/app/privacy">How Circles uses your information</a>
      </p>
    </div>
  );
}
