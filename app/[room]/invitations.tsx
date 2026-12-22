"use client";
/** Who can come in: open invitations, approved applicants who could be next, and people invited directly. */
import { useCallback, useEffect, useState } from "react";
import type { Invited } from "@/lib/server/staff";
import { Banner, Cohort, Empty, Pill, at, emailLabel, memberLabel, stepLabel, useRunner } from "./kit";
import { Code, Renew, codeState } from "./invitation";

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
  open: Open[];
  approved: { id: string; name: string; email: string; role: string; city: string; country: string }[];
  cohorts: string[];
};

export function Invitations({ openMember }: { openMember: (id: string) => void }) {
  const { busy, message, setMessage, run } = useRunner();
  const [data, setData] = useState<Data>();
  const [made, setMade] = useState<{ name: string; invited: Invited }[]>([]);
  const [progress, setProgress] = useState("");
  const load = useCallback(async () => {
    const found = await run<Data>({ action: "invitations" });
    if (found) setData(found);
  }, [run]);
  useEffect(() => {
    void load();
  }, [load]);

  /** One at a time, so one failure never takes the others with it and the mail provider keeps up. */
  async function inviteGroup(form: HTMLFormElement) {
    const f = new FormData(form);
    const chosen = f.getAll("app").map(String);
    if (!chosen.length) return setMessage({ ok: false, text: "Choose at least one person." });
    const mail = !!f.get("send");
    const what = chosen.length === 1 ? "this person" : `these ${chosen.length} people`;
    if (!confirm(`Give ${what} access now${mail ? " and email the invitation" : ", without an email"}?`)) return;
    const done: typeof made = [];
    for (const [i, id] of chosen.entries()) {
      setProgress(`Inviting ${i + 1} of ${chosen.length}…`);
      const invited = await run<Invited>({ action: "invite", id, cohort: String(f.get("cohort")), send: mail });
      if (invited) done.push({ name: data!.approved.find((a) => a.id === id)?.name ?? invited.email, invited });
    }
    setProgress("");
    setMade(done);
    if (done.length === chosen.length)
      setMessage({ ok: true, text: done.length === 1 ? "One person was invited." : `${done.length} people were invited.` });
    else if (done.length) setMessage({ ok: false, text: `${done.length} of ${chosen.length} were invited. The others are still listed below.` });
    await load();
  }

  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Invitations</h1>
      </div>
      <Banner message={message} />
      {progress && <p role="status">{progress}</p>}
      {made.map(({ name, invited }) => (
        <section className="made" key={invited.code} aria-label={"Invitation for " + name}>
          <h2>{name}</h2>
          <Code made={invited} />
        </section>
      ))}
      <div className="columns">
        <div className="answers">
          <section>
            <h2 className="eyebrow">Invited, not in yet</h2>
            {data?.open.length ? (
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
                        {o.cohort && " · " + o.cohort} · invited {at(o.invited_at)}
                      </p>
                      {o.status === "invited" ? (
                        <>
                          <p className="muted" data-tone={state.works ? undefined : "warn"}>
                            {state.text}
                            {o.email_state && " · email: " + emailLabel[o.email_state].toLowerCase()}
                          </p>
                          <Renew
                            member={o.id}
                            works={state.works}
                            busy={busy}
                            run={run}
                            changed={async (invited) => {
                              setMade(invited ? [{ name: o.full_name || o.email, invited }] : []);
                              if (invited) window.scrollTo(0, 0);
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
            ) : data ? (
              <Empty title="No open invitations" text="People you invite appear here until their profile is ready." />
            ) : null}
          </section>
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
                <Cohort list={data.cohorts} />
                <label className="option">
                  <input type="checkbox" name="send" defaultChecked />
                  <span>Email the invitation</span>
                </label>
                <button className="button button-primary button-block" disabled={busy}>
                  Invite selected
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
              const invited = await run<Invited>(
                {
                  action: "invite-person",
                  email: String(f.get("email")).trim(),
                  name,
                  cohort: String(f.get("cohort")),
                  send: !!f.get("send"),
                },
                "The invitation is ready.",
              );
              if (!invited) return;
              form.reset();
              setMade([{ name, invited }]);
              window.scrollTo(0, 0);
              await load();
            }}
          >
            <h2>Invite someone directly</h2>
            <p className="muted">For people who didn’t apply through the website.</p>
            <label className="control">
              <span>Full name</span>
              <input name="name" maxLength={120} required autoComplete="off" />
            </label>
            <label className="control">
              <span>Email</span>
              <input name="email" type="email" maxLength={254} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </label>
            <Cohort list={data?.cohorts} />
            <label className="option">
              <input type="checkbox" name="send" defaultChecked />
              <span>Email the invitation</span>
            </label>
            <button className="button button-primary button-block" disabled={busy}>
              Invite
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
