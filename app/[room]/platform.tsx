"use client";
/** The switches between a private beta and the launch, how long invitations last, and announcements. */
import { useCallback, useEffect, useState } from "react";
import { switches, type Switch } from "@/lib/review";
import { Banner, Cohort, at, useRunner } from "./kit";

type Settings = Record<Switch, boolean> & { invitation_days: number };
/** What turning a switch does. `ask` is the question for changes that people notice at once. */
const about: Record<Switch, { name: string; text: string; ask?: Partial<Record<"on" | "off", string>> }> = {
  beta: { name: "Private beta", text: "Shows a small “Beta” mark to members and mentions early access in invitations." },
  member_access: {
    name: "Member access",
    text: "Members can sign in and use Circles. Off keeps everyone but the team out.",
    ask: { off: "Close Circles for every member? Only the team can still get in." },
  },
  invitations: { name: "Invitations", text: "New invitations can be made and their codes used. Nobody can join any other way." },
  applications: {
    name: "Membership applications",
    text: "The form on the public website accepts new applications.",
    ask: { off: "Close the application form on the public website?" },
  },
  maintenance: {
    name: "Maintenance",
    text: "Members see that Circles is briefly unavailable. The team can still get in.",
    ask: { on: "Show the maintenance screen to every member?" },
  },
  feed: { name: "Posts", text: "Posting, replies, reactions and saved posts." },
  discovery: { name: "Finding members", text: "The member directory, filters and search." },
  messaging: { name: "Messages", text: "Conversations, message requests and photos in them." },
  gatherings: { name: "Gatherings", text: "Creating, joining and hosting gatherings." },
  concierge: {
    name: "Concierge",
    text: "Off shows “Available soon”. On lets members send requests that the team has to answer.",
    ask: { on: "Open the concierge to members? They can then send requests that need an answer." },
  },
  survey: { name: "Short survey", text: "Adds three optional questions to “Give feedback”." },
};
const groups: { title: string; list: Switch[] }[] = [
  { title: "Access", list: ["beta", "member_access", "invitations", "applications", "maintenance"] },
  { title: "Features", list: ["feed", "discovery", "messaging", "gatherings", "concierge", "survey"] },
];
type Announcement = {
  id: string;
  title: string;
  body: string;
  cohort: string;
  by_email: boolean;
  created_at: string;
  withdrawn_at: string | null;
  seen: string;
  sent: string;
  emailed: string;
};

export function Platform() {
  const { busy, message, run } = useRunner();
  const [settings, setSettings] = useState<Settings>();
  const [news, setNews] = useState<Announcement[]>();
  const load = useCallback(async () => {
    const s = await run<{ settings: Settings }>({ action: "settings" });
    if (s) setSettings(s.settings);
    const a = await run<{ items: Announcement[] }>({ action: "announcements" });
    if (a) setNews(a.items);
  }, [run]);
  useEffect(() => {
    void load();
  }, [load]);

  async function flip(setting: Switch) {
    if (!settings) return;
    const value = !settings[setting];
    const { name, ask } = about[setting];
    const question = ask?.[value ? "on" : "off"];
    if (question && !confirm(question)) return;
    if (await run({ action: "change-setting", setting, value }, `${name} is now ${value ? "on" : "off"}.`)) await load();
  }
  return (
    <div aria-busy={busy}>
      <div className="heading">
        <h1>Platform</h1>
      </div>
      <Banner message={message} />
      {settings && (
        <div className="switchboard">
          {groups.map(({ title, list }) => (
            <section key={title}>
              <h2 className="eyebrow">{title}</h2>
              <ul>
                {list
                  .filter((id) => switches.includes(id))
                  .map((id) => (
                    <li key={id}>
                      <div>
                        <strong id={"switch-" + id}>{about[id].name}</strong>
                        <p className="muted" id={"about-" + id}>
                          {about[id].text}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        className="switch"
                        aria-checked={settings[id]}
                        aria-labelledby={"switch-" + id}
                        aria-describedby={"about-" + id}
                        disabled={busy}
                        onClick={() => flip(id)}
                      />
                    </li>
                  ))}
                {title === "Access" && (
                  <li>
                    <div>
                      <strong>How long an invitation works</strong>
                      <p className="muted">For new codes. Existing ones keep their date.</p>
                    </div>
                    <select
                      className="narrow"
                      aria-label="Days an invitation works"
                      value={settings.invitation_days}
                      disabled={busy}
                      onChange={async (e) => {
                        const days = Number(e.target.value);
                        if (await run({ action: "invitation-days", days }, `New invitations work for ${days} days.`)) await load();
                      }}
                    >
                      {[...new Set([3, 7, 14, 21, 30, settings.invitation_days])]
                        .sort((a, b) => a - b)
                        .map((d) => (
                          <option key={d} value={d}>
                            {d} days
                          </option>
                        ))}
                    </select>
                  </li>
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div className="heading">
        <h2>Announcements</h2>
      </div>
      <div className="columns">
        <div>
          {news?.length ? (
            <ul className="cards">
              {news.map((a) => (
                <li className="card" key={a.id}>
                  <header>
                    <strong>{a.title}</strong>
                    {a.withdrawn_at && <span className="muted">Withdrawn</span>}
                  </header>
                  <p className="words">{a.body}</p>
                  <p className="muted">
                    {at(a.created_at)} · {a.cohort || "Everyone"} · read by {a.seen} of {a.sent}
                    {a.by_email ? ` · emailed to ${a.emailed}` : ""}
                  </p>
                  {!a.withdrawn_at && (
                    <div className="buttons">
                      <button
                        className="link"
                        disabled={busy}
                        onClick={async () => {
                          if (!confirm("Withdraw this announcement? Emails that already went out can’t be taken back.")) return;
                          if (await run({ action: "withdraw-announcement", announcement: a.id }, "Announcement withdrawn.")) await load();
                        }}
                      >
                        Withdraw
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : news ? (
            <p className="muted">No announcements yet.</p>
          ) : null}
        </div>
        <aside className="panel still">
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              const cohort = String(f.get("cohort")).trim();
              const email = !!f.get("email");
              const who = cohort ? `the members in “${cohort}”` : "every member";
              if (!confirm(`Publish this to ${who}${email ? " and email those who asked for news" : ""}?`)) return;
              const done = await run(
                { action: "announce", title: String(f.get("title")), body: String(f.get("body")), cohort, email },
                "Announcement published.",
              );
              if (done === undefined) return;
              form.reset();
              await load();
            }}
          >
            <h2>New announcement</h2>
            <label className="control">
              <span>Title</span>
              <input name="title" maxLength={120} required />
            </label>
            <label className="control">
              <span>Text</span>
              <textarea name="body" rows={5} maxLength={4000} required />
            </label>
            <Cohort />
            <label className="option">
              <input type="checkbox" name="email" />
              <span>
                Also by email
                <span className="muted">Only to members who asked for news from Circles</span>
              </span>
            </label>
            <button className="button button-primary button-block" disabled={busy}>
              Publish
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
