import type { Metadata } from "next";
import { Empty, Head, PersonRow, Resting } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionForm } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { displayName, people, personFields, signed } from "@/lib/server/data";
import { startConversation } from "@/lib/actions/member";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "New message" };

export default async function NewMessage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const v = await requireMember("/app/messages/new");
  if (!v.settings.messaging) return <Resting title="New message" icon="messages">Messages are switched off just now. Your conversations are safe.</Resting>;
  const to = (await searchParams).to?.replace(/^@/, "").toLowerCase();
  if (to && /^[a-z0-9_.]{1,30}$/.test(to)) {
    const { data: p } = await v.supabase.from("people").select(personFields).eq("handle", to).maybeSingle();
    if (p?.id && p.id !== v.id) {
      const { data: existing } = await v.supabase.rpc("inbox");
      const open = existing?.find((c) => c.other === p.id && c.state !== "declined");
      if (open) redirect("/app/messages/" + open.conversation_id);
      const avatar = await signed(v, "avatars", [p.avatar_path]);
      return (
        <div className="page">
          <Head title="New message" back={{ href: "/app/messages", label: "Messages" }} />
          <div className="row card" style={{ marginBottom: 16 }}>
            <Avatar name={displayName(p)} src={avatar.get(p.avatar_path ?? "")} />
            <span className="grow"><span className="name" style={{ display: "block" }}>{displayName(p)}</span><span className="sub" style={{ display: "block" }}>@{p.handle}</span></span>
          </div>
          {p.relation !== "connection" && (
            <p className="notice" style={{ marginBottom: 16 }}>
              You're not connected, so your first message arrives as a request. Its text stays hidden until {p.full_name?.split(" ")[0]} accepts, and you can send one message until then.
            </p>
          )}
          <ActionForm action={startConversation} submit="Send" pending="Sending…">
            <input type="hidden" name="target" value={p.id} />
            <label className="field">
              <span>Message</span>
              <textarea name="body" maxLength={4000} required autoFocus />
            </label>
          </ActionForm>
        </div>
      );
    }
  }
  const { data: links } = await v.supabase.from("connections").select("requester, addressee").eq("status", "accepted");
  const who = await people(v, (links ?? []).map((l) => (l.requester === v.id ? l.addressee : l.requester)));
  const list = [...who.values()].sort((a, b) => displayName(a).localeCompare(displayName(b)));
  return (
    <div className="page">
      <Head title="New message" back={{ href: "/app/messages", label: "Messages" }} />
      {list.length ? (
        <>
          <p className="list-label">Your connections</p>
          <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
            {list.map((p) => (
              <li key={p.id}><PersonRow href={"/app/messages/new?to=" + p.handle} name={displayName(p)} sub={"@" + p.handle} avatar={p.avatar} /></li>
            ))}
          </ul>
          <p className="list-foot">To write to someone else, open their profile. If they accept requests and you share a community or a gathering, you can send one.</p>
        </>
      ) : (
        <Empty icon="people" title="No connections yet" action={<a className="btn primary" href="/app/network/members">Find members</a>}>
          Connect with members first, or open a profile to send a request.
        </Empty>
      )}
    </div>
  );
}
