"use client";
/**
 * How the beta is going, in totals. Staff and test accounts are left out, days are counted in UTC,
 * and nothing here says what anyone wrote.
 */
import { useCallback, useEffect, useState } from "react";
import { Banner, stepLabel, useRunner } from "./kit";

type Counts<K extends string> = Record<K, number>;
type Analytics = {
  members: Counts<"active" | "onboarding" | "invited" | "left_out">;
  acquisition: Counts<"received" | "approved" | "invited" | "redeemed" | "finished"> & { minutes: number | null };
  steps: Record<string, number>;
  stopped_at: Record<string, number>;
  daily: ({ day: string } & Counts<Series>)[];
  engagement: Counts<
    | "active_today"
    | "active_week"
    | "active_period"
    | "returning"
    | "sessions"
    | "active_days"
    | "profile_views"
    | "searches"
    | "requests"
    | "accepted"
    | "posts"
    | "comments"
    | "conversations"
    | "gatherings"
    | "attending"
  >;
  retention: { day: number; members: number; back: number }[];
  inactive: number;
  connection: Counts<
    | "joined"
    | "connected"
    | "openers"
    | "answered"
    | "reciprocal"
    | "accepted"
    | "talked"
    | "interacted"
    | "back_after"
    | "contributed"
    | "only_browsed"
  > & { hours_to_connection: number | null; hours_to_conversation: number | null };
};
type Series = "active" | "joined" | "posts" | "messages";
const charts: { id: Series; title: string; one: string; many: string }[] = [
  { id: "active", title: "Active members per day", one: "active member", many: "active members" },
  { id: "joined", title: "New members per day", one: "new member", many: "new members" },
  { id: "posts", title: "Posts per day", one: "post", many: "posts" },
  { id: "messages", title: "Messages per day", one: "message", many: "messages" },
];

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const number = new Intl.NumberFormat("en-GB");
const presets = [7, 14, 30, 90];
const last = (days: number) => ({ since: iso(Date.now() - (days - 1) * DAY), until: iso(Date.now()) });

export function Figures() {
  const { busy, message, setMessage, run } = useRunner();
  const [range, setRange] = useState(() => last(14));
  const [data, setData] = useState<Analytics>();
  const load = useCallback(
    async (next: { since: string; until: string }) => {
      const found = await run<Analytics>({ action: "figures", ...next });
      if (!found) return;
      setRange(next);
      setData(found);
    },
    [run],
  );
  useEffect(() => {
    void load(last(14));
  }, [load]);
  const days = Math.round((Date.parse(range.until) - Date.parse(range.since)) / DAY) + 1;
  return (
    <div className="figures" aria-busy={busy}>
      <div className="heading">
        <h1>Figures</h1>
      </div>
      <Banner message={message} />
      <form
        className="range"
        key={range.since + range.until}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const [since, until] = [String(f.get("since")), String(f.get("until"))];
          const span = (Date.parse(until) - Date.parse(since)) / DAY;
          if (!(span >= 0 && span < 92)) return setMessage({ ok: false, text: "Choose a period of up to three months." });
          setMessage(undefined);
          void load({ since, until });
        }}
      >
        <div className="tabs" role="group" aria-label="Period">
          {presets.map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={days === n && range.until === iso(Date.now())}
              onClick={() => load(last(n))}
            >
              Last {n} days
            </button>
          ))}
        </div>
        <label>
          <span>From</span>
          <input type="date" name="since" defaultValue={range.since} max={iso(Date.now())} required />
        </label>
        <label>
          <span>to</span>
          <input type="date" name="until" defaultValue={range.until} max={iso(Date.now())} required />
        </label>
        <button className="button button-secondary small">Show</button>
      </form>
      {data && <Sheet data={data} />}
    </div>
  );
}

function Sheet({ data }: { data: Analytics }) {
  const { members, acquisition: a, engagement: e, connection: c } = data;
  const started = data.steps.started ?? 0;
  const stopped = Object.entries(data.stopped_at);
  return (
    <>
      <section>
        <h2>Now</h2>
        <dl className="stats">
          <Stat name="Active members" value={members.active} />
          <Stat name="Here today" value={e.active_today} />
          <Stat name="Here in the last 7 days" value={e.active_week} />
          <Stat name="Away for 14 days or more" value={data.inactive} />
          <Stat name="Setting up" value={members.onboarding} />
          <Stat name="Invited, not in yet" value={members.invited} />
        </dl>
        <p className="hint">
          {members.left_out === 1 ? "One staff or test account is" : `${members.left_out} staff and test accounts are`} left out everywhere below.
        </p>
      </section>

      <section>
        <h2>Day by day</h2>
        <div className="charts">
          {charts.map((chart) => (
            <Columns key={chart.id} {...chart} days={data.daily.map((d) => ({ day: d.day, value: d[chart.id] }))} />
          ))}
        </div>
        <details className="propose">
          <summary>Show as a table</summary>
          <div className="scroll" tabIndex={0} role="region" aria-label="Day by day, as a table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Active</th>
                  <th scope="col">New</th>
                  <th scope="col">Posts</th>
                  <th scope="col">Messages</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.toReversed().map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{long.format(Date.parse(d.day))}</th>
                    <td>{d.active}</td>
                    <td>{d.joined}</td>
                    <td>{d.posts}</td>
                    <td>{d.messages}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <div className="halves">
        <section>
          <h2>From application to member</h2>
          <Bars
            rows={[
              ["Applications received", a.received],
              ["Approved", a.approved],
              ["Invited", a.invited],
              ["Used their code", a.redeemed],
              ["Finished setting up", a.finished],
            ]}
          />
          <p className="hint">
            What happened in this period. The steps can be different people.
            {a.minutes !== null && ` Setting up usually takes ${a.minutes < 1 ? "under a minute" : a.minutes === 1 ? "one minute" : `${number.format(a.minutes)} minutes`}.`}
          </p>
        </section>
        <section>
          <h2>Setting up</h2>
          {started ? (
            <Bars
              of={started}
              rows={[
                ["Started", started],
                ...Object.entries(stepLabel).map(([id, name]) => [name, data.steps[id] ?? 0] as [string, number]),
                ["Finished", data.steps.finished ?? 0],
              ]}
            />
          ) : (
            <p className="muted">Nobody started setting up in this period.</p>
          )}
          {stopped.length > 0 && (
            <p className="hint">
              Stopped for over a day at: {stopped.map(([step, n]) => `${(stepLabel[step] ?? step).toLowerCase()} (${n})`).join(", ")}.
            </p>
          )}
        </section>
      </div>

      <div className="halves">
        <section>
          <h2>Coming back</h2>
          {data.retention.some((r) => r.members > 0) ? (
            <Bars
              share
              rows={data.retention.map((r) => [
                r.day === 1 ? "A day after joining" : `${r.day} days after joining`,
                r.back,
                r.members,
              ])}
            />
          ) : (
            <p className="muted">Nobody has been a member for a full day yet.</p>
          )}
          <p className="hint">Members who were here on that day or later, of everyone who joined long enough ago. Not limited to the period.</p>
        </section>
        <section>
          <h2>Meeting each other</h2>
          <dl className="lines">
            <Line name="New members who made a connection" value={part(c.connected, c.joined)} />
            <Line name="Time to a first connection" value={hours(c.hours_to_connection)} />
            <Line name="Time to a first message" value={hours(c.hours_to_conversation)} />
            <Line name="People who started a conversation and got a reply" value={part(c.answered, c.openers)} />
            <Line name="Conversations with both sides writing" value={part(c.reciprocal, e.conversations)} />
            <Line name="New connections that led to a conversation" value={part(c.talked, c.accepted)} />
            <Line name="Came back after first taking part" value={part(c.back_after, c.interacted)} />
            <Line name="Took part, rather than only looking around" value={part(c.contributed, c.contributed + c.only_browsed)} />
          </dl>
          <p className="hint">Times are the middle value for members who joined in this period.</p>
        </section>
      </div>

      <section>
        <h2>In this period</h2>
        <dl className="lines two">
          <Line name="Members who were here" value={number.format(e.active_period)} />
          <Line name="Here on more than one day" value={part(e.returning, e.active_period)} />
          <Line
            name="Visits per member per active day"
            value={e.active_days ? (e.sessions / e.active_days).toFixed(1) : "—"}
          />
          <Line name="Profiles viewed" value={number.format(e.profile_views)} />
          <Line name="Searches" value={number.format(e.searches)} />
          <Line name="Connection requests sent" value={number.format(e.requests)} />
          <Line name="Requests accepted" value={number.format(e.accepted)} />
          <Line name="Posts" value={number.format(e.posts)} />
          <Line name="Comments and replies" value={number.format(e.comments)} />
          <Line name="New conversations" value={number.format(e.conversations)} />
          <Line name="Gatherings created" value={number.format(e.gatherings)} />
          <Line name="Places taken at gatherings" value={number.format(e.attending)} />
        </dl>
      </section>
    </>
  );
}

const part = (n: number, of: number) => (of ? `${number.format(n)} of ${number.format(of)}` : "—");
const hours = (h: number | null) =>
  h === null ? "—" : h < 1 ? "Under an hour" : h < 48 ? `${Math.round(h)} ${Math.round(h) === 1 ? "hour" : "hours"}` : `${Math.round(h / 24)} days`;

function Stat({ name, value }: { name: string; value: number }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{number.format(value)}</dd>
    </div>
  );
}
function Line({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Horizontal bars with their value at the end. With a third number, each bar is a share of that. */
function Bars({ rows, of, share }: { rows: [name: string, value: number, of?: number][]; of?: number; share?: boolean }) {
  const max = of ?? Math.max(1, ...rows.map(([, n]) => n));
  return (
    <ul className="bars">
      {rows.map(([name, value, whole]) => (
        <li key={name}>
          <span>{name}</span>
          <span className="track" aria-hidden="true">
            {value > 0 && <span style={{ width: `${(value / (share ? whole || 1 : max)) * 100}%` }} />}
          </span>
          <span className="n">{share ? part(value, whole ?? 0) : number.format(value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The smallest round number at or above a maximum, so the axis reads easily. */
function round(max: number) {
  if (max <= 2) return 2;
  const size = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map((n) => n * size).find((n) => n >= max)!;
}
/** One series per day as columns. The pointer or the arrow keys read out a day; the table has them all. */
function Columns({ title, one, many, days }: { title: string; one: string; many: string; days: { day: string; value: number }[] }) {
  const [at, setAt] = useState<number>();
  const top = round(Math.max(0, ...days.map((d) => d.value)));
  const total = days.reduce((sum, d) => sum + d.value, 0);
  const peak = days.reduce((best, d) => (d.value > best.value ? d : best), days[0]);
  const chosen = at === undefined ? undefined : days[at];
  const say = (d: { day: string; value: number }) => `${long.format(Date.parse(d.day))}: ${d.value} ${d.value === 1 ? one : many}`;
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <div
        className="plot"
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${title}. ${total ? `Highest on ${say(peak)}.` : "Nothing in this period."} Use the arrow keys to read each day.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days.length))));
        }}
        onPointerLeave={() => setAt(undefined)}
        onBlur={() => setAt(undefined)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          setAt((now) => Math.min(days.length - 1, Math.max(0, now === undefined ? (step > 0 ? 0 : days.length - 1) : now + step)));
        }}
      >
        <span className="grid" aria-hidden="true">
          <span>{number.format(top)}</span>
        </span>
        <span className="grid half" aria-hidden="true">
          <span>{number.format(top / 2)}</span>
        </span>
        {days.map((d, i) => (
          <span className="column" key={d.day} data-on={i === at || undefined}>
            {d.value > 0 && <span style={{ height: `${(d.value / top) * 100}%` }} />}
          </span>
        ))}
        {chosen && (
          <span
            className="tip"
            aria-hidden="true"
            style={{ left: `clamp(56px, ${((at! + 0.5) / days.length) * 100}%, calc(100% - 56px))` }}
          >
            <strong>{number.format(chosen.value)}</strong> {long.format(Date.parse(chosen.day))}
          </span>
        )}
      </div>
      <div className="axis" aria-hidden="true">
        <span>{short.format(Date.parse(days[0].day))}</span>
        <span>{short.format(Date.parse(days[days.length - 1].day))}</span>
      </div>
      <p className="sr-only" aria-live="polite">
        {chosen ? say(chosen) : ""}
      </p>
    </figure>
  );
}
