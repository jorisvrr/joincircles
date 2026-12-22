import type { Metadata } from "next";
import { Empty, Head, Resting } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { Seen } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { ago, displayName, people } from "@/lib/server/data";

export const metadata: Metadata = { title: "Messages" };

export default async function Messages({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const v = await requireMember("/app/messages");
  if (!v.settings.messaging) return <Resting title="Messages" icon="messages">Messages are switched off just now. Your conversations are safe.</Resting>;
  const archived = !!(await searchParams).archived;
  const { data, error } = await v.supabase.rpc("inbox");
  if (error) throw new Error("Inbox unavailable");
  const who = await people(v, (data ?? []).map((c) => c.other));
  const rows = (data ?? []).filter((c) => who.has(c.other) && c.archived === archived);
  const requests = rows.filter((c) => c.state === "request_in");
  const threads = rows.filter((c) => c.state !== "request_in");
  return (
    <div className="page">
      <Seen kind="messages" />
      <Head
        title="Messages"
        back={{ href: "/app/network", label: "Network", top: true }}
        actions={<a className="round" href="/app/messages/new" aria-label="New message"><Icon name="plus" /></a>}
      />
      {requests.length > 0 && (
        <>
          <p className="list-label">Requests</p>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {requests.map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id}>
                  <a className="row" href={"/app/messages/" + c.conversation_id}>
                    <Avatar name={displayName(p)} src={p.avatar} />
                    <span className="grow"><span className="name" style={{ display: "block" }}>{displayName(p)}</span><span className="sub" style={{ display: "block" }}>@{p.handle} · Wants to send you a message</span></span>
                    <span className="meta">{ago(c.last_message_at)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="list-foot">A request's message stays hidden until you accept. They aren't told whether you've seen it.</p>
        </>
      )}
      {threads.length ? (
        <ul className="list" style={{ "--inset": "72px", marginTop: requests.length ? 20 : 0 } as React.CSSProperties}>
          {threads.map((c) => {
            const p = who.get(c.other)!;
            const line = c.state === "request_out" ? "Request sent" : c.last_deleted ? "Message deleted" : c.last_body || c.last_photo ? (c.last_sender === v.id ? "You: " : "") + (c.last_body || "Photo") : "No messages yet";
            return (
              <li key={c.conversation_id}>
                <a className="row" href={"/app/messages/" + c.conversation_id}>
                  <Avatar name={displayName(p)} src={p.avatar} />
                  <span className="grow">
                    <span className="name" style={{ display: "block", fontWeight: c.unread ? 700 : 600 }}>{displayName(p)}</span>
                    <span className="sub" style={{ display: "block", color: c.unread ? "var(--label)" : undefined }}>{line}</span>
                  </span>
                  <span style={{ display: "grid", justifyItems: "end", gap: 4 }}>
                    <span className="meta">{ago(c.last_message_at)}</span>
                    {c.unread > 0 && <span className="unread" aria-label={c.unread + " unread"}>{c.unread}</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        !requests.length && (
          <Empty icon="messages" title={archived ? "Nothing archived" : "No conversations yet"} action={<a className="btn primary" href="/app/messages/new">New message</a>}>
            You can write to your connections. Members who share a community or a gathering with someone can send one request, if that person allows it.
          </Empty>
        )
      )}
      <p className="list-foot" style={{ marginTop: 16 }}>
        <a className="link" href={archived ? "/app/messages" : "/app/messages?archived=1"}>{archived ? "Back to messages" : "Archived conversations"}</a>
        <br />
        Messages are private between you and the other member, and Circles staff can't browse them. They're encrypted in transit and at rest, but not end-to-end encrypted.
      </p>
    </div>
  );
}
