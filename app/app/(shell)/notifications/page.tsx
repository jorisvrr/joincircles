import Link from "next/link";
import type { Metadata } from "next";
import { Empty, Head, Marks } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { Seen } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { ago, displayName, people, verifiedOf } from "@/lib/server/data";
import { deleteNotification, openNotification, readAllNotifications } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Notifications" };

const text: Record<string, string> = {
  "connection.request": "wants to connect with you",
  "connection.accepted": "accepted your connection",
  "post.mention": "mentioned you in a post",
  "comment.mention": "mentioned you in a reply",
  "post.comment": "replied to your post",
  "comment.reply": "answered your reply",
  "message.request": "would like to send you a message",
  "gathering.invited": "invited you to a gathering",
  "gathering.request": "asked to join your gathering",
  "gathering.accepted": "confirmed your place at a gathering",
  "gathering.joined": "is coming to your gathering",
  "gathering.updated": "changed the time or place of a gathering",
  "gathering.cancelled": "cancelled a gathering",
  "concierge.message": "The concierge team replied to your request",
  "concierge.status": "Your concierge request has an update",
  "concierge.proposal": "The concierge team has a suggestion for you",
  "announcement.published": "News from Circles",
  "membership.welcome": "Welcome to Circles. Your membership is active.",
};
const filters = [["", "All"], ["connections", "Connections"], ["messages", "Messages"], ["mentions", "Mentions"], ["replies", "Replies"], ["gatherings", "Gatherings"], ["announcements", "From Circles"]];
const zoned = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" });
const group = (iso: string) => {
  const d = (Date.now() - Date.parse(iso)) / 86400_000;
  const today = zoned.format(new Date()) === zoned.format(new Date(iso));
  return today ? "Today" : zoned.format(new Date(Date.now() - 86400_000)) === zoned.format(new Date(iso)) ? "Yesterday" : d < 7 ? "This week" : "Earlier";
};

export default async function Notifications({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const v = await requireMember("/app/notifications");
  const category = (await searchParams).category;
  let query = v.supabase.from("notifications").select("id, category, kind, actor, link, created_at, read_at").order("created_at", { ascending: false }).limit(100);
  if (category && filters.some(([key]) => key === category)) query = query.eq("category", category);
  const { data } = await query;
  const who = await people(v, (data ?? []).map((n) => n.actor));
  const rows = (data ?? []).filter((n) => !n.actor || who.has(n.actor));
  const groups = new Map<string, typeof rows>();
  for (const n of rows) groups.set(group(n.created_at), [...(groups.get(group(n.created_at)) ?? []), n]);
  const unread = rows.some((n) => !n.read_at);
  return (
    <div className="page">
      <Seen kind="notifications" />
      <Head
        title="Notifications"
        back={{ href: "/app/today", label: "Today", top: true }}
        actions={unread ? <ActionButton className="btn small" action={readAllNotifications}>Mark all read</ActionButton> : undefined}
      />
      <nav className="chips scroll" aria-label="Filter">
        {filters.map(([key, label]) => (
          <Link key={key} className="chip tag" aria-current={(category ?? "") === key ? "page" : undefined} href={key ? "/app/notifications?category=" + key : "/app/notifications"}>
            {label}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        [...groups].map(([name, list]) => (
          <section key={name}>
            <p className="list-label">{name}</p>
            <ul className="list flat notes" style={{ "--inset": "72px" } as React.CSSProperties}>
              {list.map((n) => {
                const actor = n.actor ? who.get(n.actor) : undefined;
                const what = actor ? text[n.kind] ?? "has an update" : (text[n.kind] ?? "An update");
                return (
                  <li key={n.id} className="row">
                    <form action={openNotification.bind(null, n.id, n.link)} style={{ display: "contents" }}>
                      <button className="row" style={{ padding: 0, minHeight: 44 }}>
                        {actor ? <Avatar name={displayName(actor)} src={actor.avatar} /> : <span className="avatar"><Icon name="bell" /></span>}
                        <span className="grow">
                          <span className="line" style={{ display: "block", fontWeight: n.read_at ? 400 : 500 }}>
                            {actor && <><b>{displayName(actor)}</b><Marks designation={actor.designation} verified={verifiedOf(actor)} />{" "}</>}
                            {what}
                          </span>
                          <span className="sub" style={{ display: "block" }}>{ago(n.created_at)}</span>
                        </span>
                        {!n.read_at && <span className="unread" style={{ minWidth: 10, height: 10, padding: 0 }} aria-label="Unread" />}
                      </button>
                    </form>
                    <ActionButton className="btn plain small" action={deleteNotification.bind(null, n.id)}>
                      <span className="sr-only">Delete</span>
                      <Icon name="close" />
                    </ActionButton>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      ) : (
        <Empty icon="bell" title={category ? "Nothing here" : "No notifications yet"}>
          Requests, replies, mentions and invitations appear here.
        </Empty>
      )}
      <p className="list-foot" style={{ marginTop: 16 }}>Choose what you're notified about in <Link className="link" href="/app/account/settings">Settings</Link>.</p>
    </div>
  );
}
