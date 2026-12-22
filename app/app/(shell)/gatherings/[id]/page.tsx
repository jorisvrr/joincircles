import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Resting } from "@/components/app/blocks";
import { Avatar } from "@/components/app/avatar";
import { ActionButton } from "@/components/app/form";
import { Composer, InvitePicker, ReportButton } from "@/components/app/interactive";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { displayName, longWhen, people } from "@/lib/server/data";
import { answerJoin, joinGathering, leaveGathering, removeGuest } from "@/lib/actions/member";
import { communityName, gatheringCategories, gatheringVisibility } from "@/lib/platform";

export const metadata: Metadata = { title: "Gathering" };

export default async function Gathering({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; saved?: string }> }) {
  const { id } = await params;
  const flags = await searchParams;
  const v = await requireMember("/app/gatherings/" + id);
  if (!v.settings.gatherings) return <Resting title="Gatherings" icon="calendar">Gatherings are switched off just now. Nothing has been cancelled.</Resting>;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: g } = await v.supabase.from("gatherings").select("*").eq("id", id).maybeSingle();
  if (!g) notFound();
  const host = g.host === v.id;
  const [{ data: guests }, { data: details }, { data: places }] = await Promise.all([
    v.supabase.from("gathering_guests").select("member_id, state, note, updated_at").eq("gathering_id", id),
    v.supabase.from("gathering_details").select("place, arrangements").eq("gathering_id", id).maybeSingle(),
    v.supabase.rpc("gathering_places", { gathering: id }),
  ]);
  const myState = host ? "hosting" : (guests?.find((x) => x.member_id === v.id)?.state ?? null);
  const who = await people(v, [g.host, ...(guests ?? []).map((x) => x.member_id)]);
  const hostPerson = who.get(g.host);
  const attending = (guests ?? []).filter((x) => x.state === "attending" && who.has(x.member_id));
  const requested = (guests ?? []).filter((x) => x.state === "requested" && who.has(x.member_id));
  const invitedRows = (guests ?? []).filter((x) => x.state === "invited" && who.has(x.member_id));
  const past = Date.parse(g.ends_at) < Date.now();
  const closed = g.status !== "published" || past;
  let candidates: { id: string; name: string; handle: string; avatar?: string }[] = [];
  if (host && !closed) {
    const { data: links } = await v.supabase.from("connections").select("requester, addressee").eq("status", "accepted");
    const ids = (links ?? []).map((l) => (l.requester === v.id ? l.addressee : l.requester)).filter((x) => !(guests ?? []).some((gg) => gg.member_id === x && gg.state !== "declined" && gg.state !== "left"));
    const people_ = await people(v, ids);
    candidates = [...people_.values()].map((p) => ({ id: p.id!, name: displayName(p), handle: p.handle!, avatar: p.avatar })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return (
    <div className="page">
      <div className="bar">
        <a className="back" href="/app/gatherings"><Icon name="back" />Gatherings</a>
        <details className="menu">
          <summary className="round" aria-label="More"><Icon name="more" /></summary>
          <div className="sheet">
            <a href={`/app/gatherings/${id}/calendar`}>Add to calendar</a>
            {host && !closed && <a href={`/app/gatherings/${id}/edit`}>Edit or cancel</a>}
            {!host && <ReportButton kind="gathering" target={id} subject={g.host} />}
          </div>
        </details>
      </div>
      {flags.created && <p className="notice success">Published. Invite people below, or share it in a post.</p>}
      {flags.saved && <p className="notice success">Saved. Guests have been told about the change.</p>}
      {g.status === "cancelled" && <p className="notice error">Cancelled{g.cancel_note ? ": " + g.cancel_note : "."}</p>}
      <p className="eyebrow" style={{ marginTop: 12 }}>{gatheringCategories[g.category as keyof typeof gatheringCategories]} · {gatheringVisibility[g.visibility as keyof typeof gatheringVisibility]}</p>
      <h1 className="gathering-title">{g.title}</h1>
      <p className="secondary" style={{ margin: "0 0 4px" }}>{longWhen(g.starts_at)}</p>
      {g.area && <p className="secondary" style={{ margin: 0 }}>{g.area}</p>}

      <div className="btn-row" style={{ margin: "20px 0" }}>
        {!host && !closed && myState === "invited" && (
          <>
            <ActionButton className="btn primary" action={joinGathering.bind(null, id, "")}>Accept invitation</ActionButton>
            <ActionButton className="btn" action={leaveGathering.bind(null, id)}>Decline</ActionButton>
          </>
        )}
        {!host && !closed && (myState === null || myState === "declined" || myState === "left") && (
          <ActionButton className="btn primary" action={joinGathering.bind(null, id, "")}>{g.approval === "direct" ? "Join" : "Request an invitation"}</ActionButton>
        )}
        {!host && myState === "requested" && (
          <>
            <span className="pill">Requested</span>
            <ActionButton className="btn small" action={leaveGathering.bind(null, id)}>Withdraw</ActionButton>
          </>
        )}
        {!host && myState === "attending" && (
          <>
            <span className="pill good">You're going</span>
            {!closed && <ActionButton className="btn small" action={leaveGathering.bind(null, id)} confirm="Give up your place?">Can't make it</ActionButton>}
          </>
        )}
        {host && <span className="pill accent">You're hosting</span>}
        {typeof places === "number" && !closed && <span className="pill">{places > 0 ? `${places} of ${g.capacity} places open` : "Full"}</span>}
        <a className="btn small" href={`/app/gatherings/${id}/calendar`}><Icon name="calendar" />Calendar</a>
      </div>

      {g.summary && <p style={{ whiteSpace: "pre-wrap" }}>{g.summary}</p>}
      {g.visibility === "communities" && <p className="footnote">For {g.communities.map((c) => communityName[c]).join(", ")}.</p>}

      {(host || myState === "attending") && (
        <section className="card section">
          <h2 className="title3"><Icon name="lock" /> For confirmed guests</h2>
          <p style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>{details?.place || "The host hasn't added the place yet."}</p>
          {details?.arrangements && <p className="secondary" style={{ whiteSpace: "pre-wrap" }}>{details.arrangements}</p>}
        </section>
      )}
      {!host && myState !== "attending" && <p className="footnote">The exact place is shared with confirmed guests only.</p>}

      {hostPerson && (
        <section className="section">
          <p className="list-label">Host</p>
          <ul className="list"><li><a className="row" href={"/app/people/" + hostPerson.handle}><Avatar name={displayName(hostPerson)} src={hostPerson.avatar} /><span className="grow"><span className="name" style={{ display: "block" }}>{displayName(hostPerson)}</span><span className="sub" style={{ display: "block" }}>{hostPerson.headline}</span></span></a></li></ul>
        </section>
      )}

      {host && requested.length > 0 && (
        <section className="section">
          <p className="list-label">Asking to join</p>
          <ul className="list">
            {requested.map((r) => {
              const p = who.get(r.member_id)!;
              return (
                <li key={r.member_id} className="row" style={{ flexWrap: "wrap" }}>
                  <Avatar name={displayName(p)} src={p.avatar} size={40} />
                  <span className="grow"><span className="name" style={{ display: "block" }}>{displayName(p)}</span><span className="sub" style={{ display: "block" }}>{r.note || "@" + p.handle}</span></span>
                  <span className="btn-row">
                    <ActionButton className="btn primary small" action={answerJoin.bind(null, id, r.member_id, true)}>Confirm</ActionButton>
                    <ActionButton className="btn small" action={answerJoin.bind(null, id, r.member_id, false)}>Decline</ActionButton>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(host || myState === "attending") && (
        <section className="section">
          <p className="list-label">Coming ({attending.length})</p>
          {attending.length ? (
            <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>
              {attending.map((a) => {
                const p = who.get(a.member_id)!;
                return (
                  <li key={a.member_id} className="row">
                    <Avatar name={displayName(p)} src={p.avatar} size={40} />
                    <a className="grow" href={"/app/people/" + p.handle}><span className="name" style={{ display: "block" }}>{displayName(p)}</span><span className="sub" style={{ display: "block" }}>@{p.handle}</span></a>
                    {host && !closed && <ActionButton className="btn plain small" action={removeGuest.bind(null, id, a.member_id)} confirm={`Remove ${displayName(p)}?`}>Remove</ActionButton>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="card secondary">No one has confirmed yet.</p>
          )}
          {host && invitedRows.length > 0 && <p className="list-foot">Invited and yet to answer: {invitedRows.map((x) => displayName(who.get(x.member_id))).join(", ")}.</p>}
        </section>
      )}

      {host && !closed && (
        <section className="section">
          <p className="list-label">Invite your connections</p>
          <InvitePicker gathering={id} candidates={candidates} />
        </section>
      )}

      {(host || myState === "attending") && !closed && g.visibility !== "invite_only" && (
        <section className="section">
          <p className="list-label">Share it in a post</p>
          <Composer name={v.profile.full_name} gathering={id} />
        </section>
      )}
    </div>
  );
}
