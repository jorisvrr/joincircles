import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Marks, Resting } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { ReportButton } from "@/components/app/interactive";
import { Thread, type Message } from "@/components/app/thread";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { displayName, people, verifiedOf } from "@/lib/server/data";
import { answerRequest, block, setConversation } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Conversation" };

export default async function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireMember("/app/messages/" + id);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!v.settings.messaging) return <Resting title="Conversation" icon="messages">Messages are switched off just now. Your conversations are safe.</Resting>;
  /* Both at once: the database only returns messages from a conversation this member is in. */
  const [{ data: members }, { data: rows }] = await Promise.all([
    v.supabase.from("conversation_members").select("member_id, state, last_read_at, muted, archived").eq("conversation_id", id),
    v.supabase
      .from("messages")
      .select("id, sender, body, created_at, edited_at, deleted_at, client_id, media_path")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  const mine = members?.find((m) => m.member_id === v.id);
  const theirs = members?.find((m) => m.member_id !== v.id);
  if (!mine || !theirs) notFound();
  const who = await people(v, [theirs.member_id]);
  // A member who is suspended or has left can't be seen, but the history stays readable, closed.
  const other = who.get(theirs.member_id);
  const name = other ? displayName(other) : "Member unavailable";
  const messages = (rows ?? []).reverse() as Message[];
  const declined = theirs.state === "declined";
  return (
    <div className="page">
      <div className="bar">
        <Link className="back" href="/app/messages"><Icon name="back" />Messages</Link>
        {other ? (
          <Link className="center" href={"/app/people/" + other.handle} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Avatar name={name} src={other.avatar} size={30} />
            <span className="who" style={{ minWidth: 0 }}><span className="text">{name}</span><Marks designation={other.designation} verified={verifiedOf(other)} /></span>
          </Link>
        ) : (
          <span className="center secondary">{name}</span>
        )}
        {other && <details className="menu">
          <summary className="round" aria-label="Conversation options"><Icon name="more" /></summary>
          <div className="sheet">
            <Link href={"/app/people/" + other.handle}>View profile</Link>
            <ActionButton className="" action={setConversation.bind(null, id, { muted: !mine.muted })}>{mine.muted ? "Unmute" : "Mute"}</ActionButton>
            <ActionButton className="" action={setConversation.bind(null, id, { archived: !mine.archived })}>{mine.archived ? "Move to inbox" : "Archive"}</ActionButton>
            <ReportButton kind="member" target={other.id!} subject={other.id!} />
            <ActionButton className="destructive" action={block.bind(null, other.id!)} confirm={`Block ${name}? This conversation closes for both of you. They aren't told.`}>Block</ActionButton>
          </div>
        </details>}
      </div>
      {mine.state === "request_in" && other ? (
        <div className="card stack" style={{ marginTop: 24, textAlign: "center", justifyItems: "center" }}>
          <Avatar name={name} src={other.avatar} size={72} />
          <h1 className="title2">{name} would like to message you</h1>
          <p className="secondary" style={{ margin: 0 }}>
            @{other.handle}{other.headline ? " · " + other.headline : ""}. Their message stays hidden until you accept, and they aren't told whether you've seen this.
          </p>
          <div className="btn-row" style={{ justifyContent: "center" }}>
            <ActionButton className="btn primary" action={answerRequest.bind(null, id, true)}>Accept</ActionButton>
            <ActionButton className="btn" action={answerRequest.bind(null, id, false)}>Decline</ActionButton>
          </div>
        </div>
      ) : (
        <Thread
          conversation={id}
          me={v.id}
          otherName={name}
          initial={messages}
          hasMore={(rows?.length ?? 0) === 40}
          otherReadAt={theirs.last_read_at}
          canWrite={mine.state === "active" && !declined && !!other}
          note={
            !other
              ? "This member isn't available on Circles right now. The conversation is closed."
              : mine.state === "request_out"
              ? `Your request is with ${name.split(" ")[0]}. You can write again once they accept.`
              : declined
                ? "This conversation is closed."
                : undefined
          }
        />
      )}
    </div>
  );
}
