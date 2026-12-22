"use client";
/** Whether everything works, who signed in, and what staff did. */
import { useCallback, useEffect, useState } from "react";
import type { Activity } from "@/lib/review";
import type { Health } from "@/lib/server/health";
import { Banner, Empty, Pager, Tabs, at, emailLabel, on, useRunner } from "./kit";
import { problems } from "@/lib/problems";
import { actions, signins, staffActions } from "./words";

type Operations = {
  errors: { day: string; place: string; reason: string; total: number; last_at: string }[];
  failed_signins: number;
  limited: number;
  emails: { id: string; kind: string; state: string; updated_at: string; member: string; name: string }[];
  database_bytes: number;
  storage: Record<string, { files: number; bytes: number }>;
  health: Health;
};
type View = "status" | "signins" | "staff" | "room";
type Props = {
  staff: boolean;
  reviewer: boolean;
  openApplication: (id: string) => void;
  openMember: (id: string) => void;
};

export function Security({ staff, reviewer, openApplication, openMember }: Props) {
  const [view, setView] = useState<View>(staff ? "status" : "room");
  const options = [
    ...(staff
      ? ([
          ["status", "Status"],
          ["signins", "Member sign-ins"],
          ["staff", "Staff actions"],
        ] as const)
      : []),
    ...(reviewer ? ([["room", "Review room"]] as const) : []),
  ];
  return (
    <div className="activity">
      <div className="heading">
        <h1>{staff ? "Security" : "Activity"}</h1>
      </div>
      {options.length > 1 && <Tabs<View> label="Show" value={view} options={options} onChange={setView} />}
      {view === "status" && <Status openMember={openMember} />}
      {view === "signins" && <Signins openMember={openMember} />}
      {view === "staff" && <StaffLog />}
      {view === "room" && <RoomLog open={openApplication} />}
    </div>
  );
}

const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0) + " MB";

function Status({ openMember }: { openMember: (id: string) => void }) {
  const { busy, message, run } = useRunner();
  const [now, setNow] = useState<Operations>();
  useEffect(() => {
    void run<Operations>({ action: "operations" }).then((data) => data && setNow(data));
  }, [run]);
  if (!now) return <Banner message={message} />;
  const { health } = now;
  const files = Object.values(now.storage).reduce((sum, b) => ({ files: sum.files + b.files, bytes: sum.bytes + b.bytes }), { files: 0, bytes: 0 });
  return (
    <div className="status" aria-busy={busy}>
      <Banner message={message} />
      {health.gaps.length > 0 && (
        <p className="intake">
          Backups and checks are <strong>off</strong>. Still to set in Vercel: <code>{health.gaps.join(", ")}</code>.
        </p>
      )}
      {health.problems.map((problem) => (
        <p className="intake" data-tone="error" key={problem}>
          <strong>{problems[problem].title}.</strong> {problems[problem].text}
        </p>
      ))}
      {!health.gaps.length && !health.problems.length && (
        <p className="intake" data-tone="ok">
          No problems found.
        </p>
      )}
      <dl className="stats">
        <div>
          <dt>Last backup</dt>
          <dd className="small">{health.backup ? at(health.backup) : "None yet"}</dd>
        </div>
        <div>
          <dt>Last automatic check</dt>
          <dd className="small">{health.checked ? at(health.checked) : "None yet"}</dd>
        </div>
        <div>
          <dt>Refused sign-ins, last day</dt>
          <dd>{now.failed_signins}</dd>
        </div>
        <div>
          <dt>Blocked for too many tries</dt>
          <dd>{now.limited}</dd>
        </div>
        <div>
          <dt>Database size</dt>
          <dd>{megabytes(now.database_bytes)}</dd>
        </div>
        <div>
          <dt>Photos and files</dt>
          <dd>{megabytes(files.bytes)}</dd>
        </div>
      </dl>
      <section>
        <h2 className="eyebrow">Emails that didn’t arrive, last 30 days</h2>
        {now.emails.length ? (
          <ol className="log">
            {now.emails.map((e) => (
              <li key={e.id}>
                <strong>
                  <button className="link inline" onClick={() => openMember(e.member)}>
                    {e.name || "A member"}
                  </button>
                </strong>
                <span className="about">{e.kind}</span>
                <span className="muted">{emailLabel[e.state]}</span>
                <time className="muted" dateTime={e.updated_at}>
                  {at(e.updated_at)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">All delivered, as far as we know.</p>
        )}
      </section>
      <section>
        <h2 className="eyebrow">Errors in Circles, last 14 days</h2>
        {now.errors.length ? (
          <ol className="log">
            {now.errors.map((e) => (
              <li key={e.day + e.place + e.reason}>
                <strong className="mono">{e.place}</strong>
                <span className="about">{e.reason}</span>
                <span className="muted">
                  {e.total}× on {on(e.day)}
                </span>
                <time className="muted" dateTime={e.last_at}>
                  {at(e.last_at)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">None.</p>
        )}
      </section>
      <p className="hint">Where something went wrong and how often. Never who was looking at it or what it contained.</p>
    </div>
  );
}

/** A page of any log. */
function useLog<T>(ask: (page: number) => { action: "signins" | "history" | "activity"; page: number }) {
  const { busy, message, run } = useRunner();
  const [page, setPage] = useState(0);
  const [log, setLog] = useState<T>();
  const turn = useCallback(
    async (to: number) => {
      const data = await run<T>(ask(to));
      if (!data) return;
      setLog(data);
      setPage(to);
      window.scrollTo(0, 0);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run],
  );
  useEffect(() => {
    void turn(0);
  }, [turn]);
  return { busy, message, page, log, turn };
}
const refused = (action: string) => /refused|limited|denied/.test(action) || undefined;

type Signin = { at: string; kind: string; member: string | null; member_name: string | null; source: string };
function Signins({ openMember }: { openMember: (id: string) => void }) {
  const { busy, message, page, log, turn } = useLog<{ items: Signin[] }>((to) => ({ action: "signins", page: to }));
  return (
    <div aria-busy={busy}>
      <Banner message={message} />
      <p className="muted lead">
        Members signing in and changing how. The short code at the end recognises the same connection within the log; it isn’t an address.
      </p>
      {log?.items.length ? (
        <ol className="log">
          {log.items.map((row, i) => (
            <li key={row.at + i} data-refused={refused(row.kind)}>
              <strong>{signins[row.kind] ?? row.kind}</strong>
              <span className="about">
                {row.member && row.member_name ? (
                  <button className="link inline" onClick={() => openMember(row.member!)}>
                    {row.member_name}
                  </button>
                ) : (
                  "Unknown address"
                )}
              </span>
              <span className="muted mono">{row.source}</span>
              <time className="muted" dateTime={row.at}>
                {at(row.at)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        log && <Empty title="Nothing yet" text="Sign-ins appear here once members come in." />
      )}
      <Pager page={page} more={log?.items.length === 50} labels={["Newer", "Older"]} turn={turn} />
    </div>
  );
}

type Done = { action: string; note: string; created_at: string; actor_name: string; target_name: string | null; target_kind: string };
function StaffLog() {
  const { busy, message, page, log, turn } = useLog<{ items: Done[] }>((to) => ({ action: "history", page: to }));
  return (
    <div aria-busy={busy}>
      <Banner message={message} />
      <p className="muted lead">Everything the team did on the platform. It can’t be edited.</p>
      {log?.items.length ? (
        <ol className="log">
          {log.items.map((row, i) => (
            <li key={row.created_at + i}>
              <strong>{staffActions[row.action] ?? row.action}</strong>
              <span className="about">
                {row.target_name && row.action !== "room.opened" && <span>{row.target_name}</span>}
                {row.note && <span>{row.note}</span>}
              </span>
              <span className="muted">{row.actor_name}</span>
              <time className="muted" dateTime={row.created_at}>
                {at(row.created_at)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        log && <Empty title="Nothing yet" text="What staff change appears here." />
      )}
      <Pager page={page} more={log?.items.length === 100} labels={["Newer", "Older"]} turn={turn} />
    </div>
  );
}

function RoomLog({ open }: { open: (id: string) => void }) {
  const { busy, message, page, log, turn } = useLog<Activity>((to) => ({ action: "activity", page: to }));
  return (
    <div aria-busy={busy}>
      <Banner message={message} />
      <p className="muted lead">Everything done with applications, and every refused sign-in to this room. Kept for 12 months; it can’t be edited.</p>
      {log?.items.length ? (
        <ol className="log">
          {log.items.map((row) => (
            <li key={row.id} data-refused={refused(row.action)}>
              <strong>{actions[row.action] ?? row.action}</strong>
              <span className="about">
                {row.name && row.application_id ? (
                  <button className="link inline" onClick={() => open(row.application_id!)}>
                    {row.name}
                  </button>
                ) : row.application_id ? (
                  "Application " + row.application_id.slice(0, 8)
                ) : null}
                {row.detail && <span>{row.detail}</span>}
              </span>
              <span className="muted">
                {row.action === "applications.expired"
                  ? "Automatic"
                  : !row.actor
                    ? "Not signed in"
                    : row.actor === log.me
                      ? "You"
                      : "User " + row.actor.slice(0, 8)}
              </span>
              <time className="muted" dateTime={row.at}>
                {at(row.at)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        log && <p className="muted">Nothing on this page.</p>
      )}
      <Pager page={page} more={!!log?.more} labels={["Newer", "Older"]} turn={turn} />
    </div>
  );
}
