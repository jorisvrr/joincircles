import type { Metadata } from "next";
import { Empty, PersonRow } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { NetworkHead } from "@/components/app/network-head";
import { requireMember } from "@/lib/server/viewer";
import { ago, displayName, people } from "@/lib/server/data";
import { answerConnection, disconnect } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Requests" };

export default async function Requests() {
  const v = await requireMember("/app/network/requests");
  const [{ data: incoming }, { data: outgoing }, { data: inbox }] = await Promise.all([
    v.supabase.from("connections").select("requester, note, created_at").eq("addressee", v.id).eq("status", "pending").order("created_at", { ascending: false }),
    v.supabase.from("connections").select("addressee, created_at").eq("requester", v.id).eq("status", "pending").order("created_at", { ascending: false }),
    v.settings.messaging ? v.supabase.rpc("inbox") : Promise.resolve({ data: null }),
  ]);
  const letters = (inbox ?? []).filter((c) => c.state === "request_in");
  const who = await people(v, [...(incoming ?? []).map((r) => r.requester), ...(outgoing ?? []).map((r) => r.addressee), ...letters.map((c) => c.other)]);
  const asked = (incoming ?? []).filter((r) => who.has(r.requester));
  const mine = (outgoing ?? []).filter((r) => who.has(r.addressee));
  const written = letters.filter((c) => who.has(c.other));
  const inset = { "--inset": "72px" } as React.CSSProperties;
  return (
    <div className="page">
      <NetworkHead v={v} view="requests" />
      {!asked.length && !written.length && !mine.length && (
        <Empty icon="hand" title="No requests" action={<a className="btn primary" href="/app/network/members">Find members</a>}>
          When someone would like to connect with you or write to you, it appears here.
        </Empty>
      )}
      {asked.length > 0 && (
        <>
          <p className="list-label">Want to connect</p>
          <ul className="list" style={inset}>
            {asked.map((r) => {
              const p = who.get(r.requester)!;
              return (
                <li key={r.requester}>
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    <a href={"/app/people/" + p.handle} style={{ display: "flex", gap: 12, alignItems: "center", flex: "1 1 200px", minWidth: 0 }}>
                      <Avatar name={displayName(p)} src={p.avatar} />
                      <span className="grow">
                        <span className="name" style={{ display: "block" }}>{displayName(p)}</span>
                        <span className="sub" style={{ display: "block" }}>{r.note || [p.headline, p.city].filter(Boolean).join(" · ")}</span>
                      </span>
                    </a>
                    <span className="btn-row">
                      <ActionButton className="btn primary small" action={answerConnection.bind(null, r.requester, true)}>Accept</ActionButton>
                      <ActionButton className="btn small" action={answerConnection.bind(null, r.requester, false)}>Decline</ActionButton>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="list-foot">Nobody is told when you decline.</p>
        </>
      )}
      {written.length > 0 && (
        <>
          <p className="list-label">Would like to write to you</p>
          <ul className="list" style={inset}>
            {written.map((c) => {
              const p = who.get(c.other)!;
              return (
                <li key={c.conversation_id}>
                  <PersonRow href={"/app/messages/" + c.conversation_id} name={displayName(p)} sub={[p.headline, p.city].filter(Boolean).join(" · ")} avatar={p.avatar} />
                </li>
              );
            })}
          </ul>
        </>
      )}
      {mine.length > 0 && (
        <>
          <p className="list-label">You asked</p>
          <ul className="list" style={inset}>
            {mine.map((r) => {
              const p = who.get(r.addressee)!;
              return (
                <li key={r.addressee}>
                  <div className="row">
                    <a href={"/app/people/" + p.handle} style={{ display: "flex", gap: 12, alignItems: "center", flex: 1, minWidth: 0 }}>
                      <Avatar name={displayName(p)} src={p.avatar} />
                      <span className="grow">
                        <span className="name" style={{ display: "block" }}>{displayName(p)}</span>
                        <span className="sub" style={{ display: "block" }}>{ago(r.created_at)}</span>
                      </span>
                    </a>
                    <ActionButton className="btn small" action={disconnect.bind(null, r.addressee)}>Withdraw</ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
