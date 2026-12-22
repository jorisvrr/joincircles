import Link from "next/link";
import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { Icon, type IconName } from "@/components/app/icons";
import { MemberCard } from "@/components/app/member-card";
import { CardStage } from "@/components/app/card-stage";
import { requireMember } from "@/lib/server/viewer";
import { signed } from "@/lib/server/data";

export const metadata: Metadata = { title: "Account" };

type Row = [href: string, label: string, icon: IconName, note?: string];

function Group({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="section" aria-label={title}>
      <p className="list-label">{title}</p>
      <ul className="list" style={{ "--inset": "52px" } as React.CSSProperties}>
        {rows.map(([href, label, icon, note]) => (
          <li key={href}>
            <Link className="row" href={href}>
              <span className="row-icon"><Icon name={icon} /></span>
              <span className="grow">{label}</span>
              {note && <span className="meta">{note}</span>}
              <span className="chev"><Icon name="chevron" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function Account() {
  const v = await requireMember("/app/account");
  const p = v.profile;
  const avatar = await signed(v, "avatars", [p.avatar_path]);
  return (
    <div className="page account-home">
      <Head title="Account" />
      <div className="account-id">
      <CardStage label="Your Circles membership card">
        <MemberCard name={p.full_name} city={p.city} number={v.member.number} founder={v.member.designation === "founder"} since={v.member.joined_at} />
      </CardStage>
      <ul className="list section">
        <li>
          <Link className="row" href={"/app/people/" + p.handle}>
            <Avatar name={p.full_name} src={avatar.get(p.avatar_path ?? "")} size={48} />
            <span className="grow">
              <span className="name" style={{ display: "block" }}>{p.full_name}</span>
              <span className="sub" style={{ display: "block" }}>@{p.handle} · See your profile</span>
            </span>
            <span className="chev"><Icon name="chevron" /></span>
          </Link>
        </li>
      </ul>
      </div>
      <div className="account-rows">
      <Group
        title="Circles"
        rows={[
          ["/app/notifications", "Notifications", "bell"],
          ["/app/gatherings", "Gatherings", "calendar"],
          ["/app/plans", "Plans", "plans"],
          ["/app/concierge", "Concierge", "concierge", v.settings.concierge ? undefined : "Coming soon"],
          ["/app/network?show=saved", "Saved posts", "bookmark"],
        ]}
      />
      <Group
        title="Profile and privacy"
        rows={[
          ["/app/account/profile", "Edit profile", "people"],
          ["/app/account/privacy", "Profile privacy", "hand"],
          ["/app/account/settings", "Notifications and messages", "settings"],
          ["/app/account/blocked", "Blocked members", "lock"],
        ]}
      />
      <Group
        title="Help"
        rows={[
          ["/app/account/feedback", "Give feedback", "messages"],
          ["/app/account/install", "Add Circles to your Home Screen", "plus"],
        ]}
      />
      <section className="section" aria-label="Sign-in and data">
        <p className="list-label">Sign-in and data</p>
        <ul className="list">
          <li><Link className="row" href="/app/account/password">Change password</Link></li>
          <li><a className="row" href="/app/account/export" download>Download your information</a></li>
          <li><form method="post" action="/app/session"><button className="row">Sign out</button></form></li>
          <li><form method="post" action="/app/session"><input type="hidden" name="scope" value="global" /><button className="row">Sign out on all devices</button></form></li>
        </ul>
      </section>
      <ul className="list section">
        <li><Link className="row" href="/app/account/delete" style={{ color: "var(--danger)" }}>Delete account</Link></li>
      </ul>
      <p className="list-foot">
        Signed in as {v.email}. <Link className="link" href="/app/rules">House rules</Link> · <Link className="link" href="/app/privacy">How Circles uses your information</Link>
      </p>
      </div>
    </div>
  );
}
