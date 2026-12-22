import Link from "next/link";
import { Empty, Head, Marks } from "@/components/app/blocks";
import { Filter } from "@/components/app/filter";
import { Avatar } from "@/components/app/avatar";
import { Seen } from "@/components/app/live";
import { Icon } from "@/components/app/icons";
import type { Viewer } from "@/lib/server/viewer";
import { ago, displayName, people, verifiedOf } from "@/lib/server/data";

/** Every conversation, fetched once: the inbox and the archive are two views of the same rows. */
export async function inboxLists(v: Viewer) {
  const { data, error } = await v.supabase.rpc("inbox");
  if (error) throw new Error("Inbox unavailable");
  const who = await people(v, (data ?? []).map((c) => c.other));
  const all = (data ?? []).filter((c) => who.has(c.other));
  const list = (archived: boolean) => {
    const rows = all.filter((c) => c.archived === archived);
    const requests = rows.filter((c) => c.state === "request_in");
    const threads = rows.filter((c) => c.state !== "request_in");
    return (
    <div className="page inbox">
      <Seen kind="messages" />
      <Head
        title={archived ? "Archived" : "Messages"}
        actions={<Link className="round" href="/app/messages/new" aria-label="New message"><Icon name="plus" /></Link>}
      />
      {rows.length > 3 && <Filter label="Search messages" list={archived ? "archive" : "inbox"} />}
      <div id={archived ? "archive" : "inbox"}>
      {requests.length > 0 && (
        <>
          <p className="list-label">Requests</p>
          <ul className="list flat" style={{ "--inset": "76px" } as React.CSSProperties}>
            {requests.map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id} data-find={(displayName(p) + " " + p.handle).toLowerCase()}>
                  <Link className="row" href={"/app/messages/" + c.conversation_id}>
                    <Avatar name={displayName(p)} src={p.avatar} size={48} />
                    <span className="grow"><span className="name who"><span className="text">{displayName(p)}</span><Marks designation={p.designation} verified={verifiedOf(p)} /></span><span className="sub" style={{ display: "block" }}>@{p.handle} · Wants to send you a message</span></span>
                    <span className="meta">{ago(c.last_message_at)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="list-foot">A request's message stays hidden until you accept. They aren't told whether you've seen it.</p>
        </>
      )}
      {threads.length ? (
        <ul className="list flat" style={{ "--inset": "76px", marginTop: requests.length ? 16 : 0 } as React.CSSProperties}>
          {threads.map((c) => {
            const p = who.get(c.other)!;
            const line = c.state === "request_out" ? "Request sent" : c.last_deleted ? "Message deleted" : c.last_body || c.last_photo ? (c.last_sender === v.id ? "You: " : "") + (c.last_body || "Photo") : "No messages yet";
            return (
              <li key={c.conversation_id} data-find={(displayName(p) + " " + p.handle + " " + (c.last_body ?? "")).toLowerCase()}>
                <Link className={c.unread ? "row unread-row" : "row"} href={"/app/messages/" + c.conversation_id}>
                  <Avatar name={displayName(p)} src={p.avatar} size={48} />
                  <span className="grow">
                    <span className="name who"><span className="text">{displayName(p)}</span><Marks designation={p.designation} verified={verifiedOf(p)} /></span>
                    <span className="sub" style={{ display: "block", color: c.unread ? "var(--label)" : undefined }}>{line}</span>
                  </span>
                  <span style={{ display: "grid", justifyItems: "end", gap: 4 }}>
                    <span className="meta">{ago(c.last_message_at)}</span>
                    {c.unread > 0 && <span className="unread" aria-label={c.unread + " unread"}>{c.unread}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        !requests.length && (
          <Empty icon="messages" title={archived ? "Nothing archived" : "No conversations yet"} action={<Link className="btn primary" href="/app/messages/new">New message</Link>}>
            You can write to your connections. Members who share a community or a gathering with someone can send one request, if that person allows it.
          </Empty>
        )
      )}
      </div>
      <p className="list-foot" style={{ marginTop: 16 }}>
        <Link className="link" href={archived ? "/app/messages" : "/app/messages/archived"}>{archived ? "Back to messages" : "Archived conversations"}</Link>
        <br />
        Messages are private between you and the other member, and Circles staff can't browse them. They're encrypted in transit and at rest, but not end-to-end encrypted.
      </p>
    </div>
    );
  };
  return { main: list(false), archived: list(true) };
}

/** The right-hand side before a conversation is chosen. Hidden on phones, where the list fills the screen. */
export function ChooseOne() {
  return (
    <div className="pane-empty">
      <p>Choose a conversation, or start a new one.</p>
    </div>
  );
}
