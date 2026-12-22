"use client";
/** Who can come in: invitation links and where they stand, approved applicants who could be next, and anyone else. */
import { useCallback, useEffect, useState } from "react";
import type { Coded, Invited } from "@/lib/server/staff";
import { Banner, Cohort, Empty, Pill, Tabs, at, emailLabel, memberLabel, on, stepLabel, useRunner } from "./kit";
import {
  Code,
  Days,
  Delivery,
  LinkActions,
  LinkBox,
  Renew,
  codeState,
  copySoon,
  deliveryLine,
  linkLine,
  linkState,
  linkTone,
  type Link,
  type LinkDays,
} from "./invitation";

type Row = Link & {
  name: string;
  cohort: string;
  applied: boolean;
  redeemed_by: string | null;
  member_name: string | null;
  member_handle: string | null;
  created_by: string | null;
};
type Open = {
  id: string;
  status: string;
  cohort: string;
  invited_at: string;
  onboarding_step: string;
  full_name: string;
  email: string;
  expires_at: string | null;
  locked: boolean | null;
  withdrawn: boolean | null;
  used_at: string | null;
  email_state: string | null;
};
type Data = {
  links: Row[];
  open: Open[];
  approved: { id: string; name: string; email: string; role: string; city: string; country: string }[];
  cohorts: string[];
  days: number;
};
type Filter = "" | Row["state"];
const filters = [["", "All"], ["pending", "Pending"], ["redeemed", "Redeemed"], ["expired", "Expired"], ["revoked", "Revoked"]] as const;
type Made = { made: Invited; copied: boolean };

export function Invitations({ openMember }: { openMember: (id: string) => void }) {
  const { busy, message, setMessage, run } = useRunner();
  const [data, setData] = useState<Data>();
  const [made, setMade] = useState<Made[]>([]);
  const [coded, setCoded] = useState<{ name: string; coded: Coded }>();
  const [filter, setFilter] = useState<Filter>("");
  const [progress, setProgress] = useState("");
  const [groupSend, setGroupSend] = useState(true);
  const [directSend, setDirectSend] = useState(false);
  const load = useCallback(async () => {
    const found = await run<Data>({ action: "invitations" });
    if (found) setData(found);
  }, [run]);
  useEffect(() => {
    void load();
  }, [load]);
  const show = (next: Made[]) => {
    setMade(next);
    setCoded(undefined);
    if (next.length) window.scrollTo(0, 0);
  };

  /** One at a time, so one failure never takes the others with it and the mail provider keeps up. */
  async function inviteGroup(form: HTMLFormElement) {
    const f = new FormData(form);
    const chosen = f.getAll("app").map(String);
    if (!chosen.length) return setMessage({ ok: false, text: "Choose at least one person." });
    const what = chosen.length === 1 ? "this person" : `these ${chosen.length} people`;
    const days = Number(f.get("days")) as LinkDays;
    const cohort = String(f.get("cohort"));
    /* One link can go to the clipboard during the click; with several, each has its own Copy button. */
    if (chosen.length === 1 && !groupSend) {
      let result: Invited | undefined;
      const ready = run<Invited>({ action: "invite", id: chosen[0], cohort, send: false, days }).then((r) => (result = r)?.link);
      const copied = await copySoon(ready);
      await ready;
      if (result) {
        setMessage(undefined);
        show([{ made: result, copied }]);
      }
      return load();
    }
    if (!confirm(groupSend ? `Email an invitation to ${what}?` : `Make invitation links for ${what}?`)) return;
    const done: Made[] = [];
    for (const [i, id] of chosen.entries()) {
      setProgress(`Inviting ${i + 1} of ${chosen.length}…`);
      const result = await run<Invited>({ action: "invite", id, cohort, send: groupSend, days });
      if (result) done.push({ made: result, copied: false });
    }
    setProgress("");
    show(done);
    if (done.length === chosen.length)
      setMessage({ ok: true, text: done.length === 1 ? "One person was invited." : `${done.length} people were invited.` });
    else if (done.length) setMessage({ ok: false, text: `${done.length} of ${chosen.length} were invited. The others are still listed.` });
    await load();
  }

  const shown = data?.links.filter((l) => !filter || l.state === filter) ?? [];
  const count = (state: Filter) => data?.links.filter((l) => l.state === state).length ?? 0;
  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Invitations</h1>
      </div>
      <Banner message={message} />
      {progress && <p role="status">{progress}</p>}
      {made.map(({ made: m, copied }) => (
        <section className="made" key={m.link} aria-label={"Invitation for " + (m.name || m.email || "anyone with the link")}>
          {(m.name || m.email) && <h2>{m.name || m.email}</h2>}
          <LinkBox made={m} copied={copied} />
        </section>
      ))}
      {coded && (
        <section className="made" aria-label={"Invitation for " + coded.name}>
          <h2>{coded.name}</h2>
          <Code made={coded.coded} />
        </section>
      )}
      <div className="columns">
        <div className="answers">
          <section>
            <h2 className="eyebrow">Invitation links</h2>
            {data?.links.length ? (
              <>
                <Tabs
                  label="Show"
                  options={filters.map(([id, name]) => [id, id ? `${name} ${count(id)}` : name] as const)}
                  value={filter}
                  onChange={setFilter}
                />
                {shown.length ? (
                  <ul className="cards">
                    {shown.map((l) => (
                      <li key={l.id} className="card invitation-card">
                        <header>
                          <strong>{l.name || l.email || "Anyone with the link"}</strong>
                          <Pill tone={linkTone[l.state]}>{linkState[l.state]}</Pill>
                        </header>
                        <p className="muted">
                          {[l.name && l.email, l.applied ? "Applied" : "Invited directly", l.cohort, deliveryLine(l)].filter(Boolean).join(" · ")}
                        </p>
                        <p className="muted">
                          Made {at(l.created_at)}
                          {l.created_by && " by " + l.created_by} · {linkLine(l)}
                        </p>
                        {l.redeemed_by && (
                          <p>
                            <button className="link inline" onClick={() => openMember(l.redeemed_by!)}>
                              {l.member_name || "Their membership"}
                              {l.member_handle && " · @" + l.member_handle}
                            </button>
                          </p>
                        )}
                        <LinkActions
                          link={l}
                          busy={busy}
                          run={run}
                          changed={async (next, copied) => {
                            show(next ? [{ made: next, copied: !!copied }] : []);
                            await load();
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">None {filter ? linkState[filter].toLowerCase() : ""}.</p>
                )}
              </>
            ) : data ? (
              <Empty title="No invitations yet" text="Links you make appear here, with when they were used and by whom." />
            ) : null}
          </section>
          {!!data?.open.length && (
            <section>
              <h2 className="eyebrow">Accounts being set up</h2>
              <ul className="cards">
                {data.open.map((o) => {
                  const state = codeState({ ...o, locked: !!o.locked, withdrawn: !!o.withdrawn });
                  return (
                    <li key={o.id} className="card">
                      <header>
                        <button className="link inline" onClick={() => openMember(o.id)}>
                          {o.full_name || o.email}
                        </button>
                        <Pill tone={o.status}>{memberLabel[o.status]}</Pill>
                      </header>
                      <p className="muted">
                        {o.email}
                        {o.cohort && " · " + o.cohort} · invited {on(o.invited_at)}
                      </p>
                      {o.status === "invited" ? (
                        <>
                          {/* Invited with a code, before links. */}
                          <p className="muted" data-tone={state.works ? undefined : "warn"}>
                            {state.text}
                            {o.email_state && " · email: " + emailLabel[o.email_state].toLowerCase()}
                          </p>
                          <Renew
                            member={o.id}
                            works={state.works}
                            busy={busy}
                            run={run}
                            changed={async (next) => {
                              setMade([]);
                              setCoded(next ? { name: o.full_name || o.email, coded: next } : undefined);
                              if (next) window.scrollTo(0, 0);
                              await load();
                            }}
                          />
                        </>
                      ) : (
                        <p className="muted">Setting up, now at “{stepLabel[o.onboarding_step] ?? o.onboarding_step}”.</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
        <aside className="panel still">
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              void inviteGroup(e.currentTarget);
            }}
          >
            <h2>Approved applicants</h2>
            {data?.approved.length ? (
              <>
                <fieldset className="choose" disabled={busy}>
                  <legend className="sr-only">Who to invite</legend>
                  {data.approved.map((a) => (
                    <label className="option" key={a.id}>
                      <input type="checkbox" name="app" value={a.id} />
                      <span>
                        {a.name}
                        {/* Two people can share a name: the address tells them apart. */}
                        <span className="muted">{[a.email, a.role, a.city].filter(Boolean).join(" · ")}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <p className="muted">Only their own address can accept the link. What they told us fills in their profile, for them to change.</p>
                <Cohort list={data.cohorts} />
                <Days value={data.days} />
                <Delivery send={groupSend} onChange={setGroupSend} />
                <button className="button button-primary button-block" disabled={busy}>
                  {groupSend ? "Send invitation" : "Create & copy link"}
                </button>
              </>
            ) : (
              <p className="muted">{data ? "Everyone approved has been invited." : "Loading…"}</p>
            )}
          </form>
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              const name = String(f.get("name")).trim();
              const email = String(f.get("email")).trim();
              const send = directSend;
              if (send && !email) return setMessage({ ok: false, text: "Add the email address to send it to." });
              let result: Invited | undefined;
              /* The link box says what happened; no second message above it. */
              setMessage(undefined);
              const ready = run<Invited>({
                action: "invite-person",
                email,
                name,
                cohort: String(f.get("cohort")),
                send,
                days: Number(f.get("days")) as LinkDays,
              }).then((r) => (result = r)?.link);
              const copied = send ? false : await copySoon(ready);
              await ready;
              if (!result) return;
              form.reset();
              show([{ made: result, copied }]);
              await load();
            }}
          >
            <h2>Invite someone directly</h2>
            <p className="muted">For people who didn’t apply. A link takes seconds: send it on Instagram, WhatsApp or Messages.</p>
            <label className="control">
              <span>Name (optional)</span>
              <input name="name" maxLength={120} autoComplete="off" />
            </label>
            <label className="control">
              <span>{directSend ? "Email" : "Email (optional)"}</span>
              <input name="email" type="email" maxLength={254} required={directSend} autoComplete="off" autoCapitalize="none" spellCheck={false} />
              <small className="muted">
                {directSend ? "Only this address can accept it." : "With an address, only that address can accept it. Without one, whoever confirms an address first."}
              </small>
            </label>
            <Cohort list={data?.cohorts} />
            <Days value={data?.days} />
            <Delivery send={directSend} onChange={setDirectSend} />
            <button className="button button-primary button-block" disabled={busy}>
              {directSend ? "Send invitation" : "Create & copy link"}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
