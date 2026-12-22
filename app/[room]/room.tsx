"use client";
import { useEffect, useRef, useState } from "react";
import { Orbit } from "@/components/brand";
import type { Access } from "@/lib/review";
import Applications from "./applications";
import { Community } from "./community";
import { Concierge } from "./concierge";
import { Feedback } from "./feedback";
import { Figures } from "./figures";
import { Invitations } from "./invitations";
import { RoomContext } from "./kit";
import { Members } from "./members";
import { Platform } from "./platform";
import { Security } from "./security";
import { send } from "./send";

const everyone = ["founder", "admin"];
/** What each role works with. The server and the database decide again for every command. */
const sections = [
  { id: "applications", label: "Applications", roles: [] },
  { id: "members", label: "Members", roles: everyone },
  { id: "invitations", label: "Invitations", roles: everyone },
  { id: "community", label: "Community", roles: [...everyone, "moderator"] },
  { id: "concierge", label: "Concierge", roles: [...everyone, "concierge"] },
  { id: "feedback", label: "Feedback", roles: everyone },
  { id: "figures", label: "Figures", roles: everyone },
  { id: "platform", label: "Platform", roles: everyone },
  { id: "security", label: "Security", roles: everyone },
] as const;
type Section = (typeof sections)[number]["id"];

const IDLE = 30 * 60_000;

export default function Room({ access }: { access: Access }) {
  const { reviewer, role } = access;
  const staff = !!role && everyone.includes(role);
  const open = sections.filter(({ id, roles }) =>
    id === "applications"
      ? reviewer
      : id === "security"
        ? staff || reviewer
        : !!role && (roles as readonly string[]).includes(role),
  );
  /** `about` opens one record in a section; `turn` starts the section afresh when it is chosen again. */
  const [at, setAt] = useState<{ section: Section; about?: string; turn: number }>({
    section: open[0]?.id ?? "applications",
    turn: 0,
  });
  const [busy, setBusy] = useState(0);
  const [gone, setGone] = useState(false);
  const go = (section: Section, about?: string) => {
    setAt((now) => ({ section, about, turn: now.turn + 1 }));
    window.scrollTo(0, 0);
  };
  const context = useRef({
    leave() {
      setGone(true);
      location.reload();
    },
    working: (change: 1 | -1) => setBusy((n) => n + change),
  }).current;

  /* The session ends after half an hour without activity; the screen shouldn't outlive it. */
  useEffect(() => {
    let timer = setTimeout(context.leave, IDLE);
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(context.leave, IDLE);
    };
    for (const event of ["pointerdown", "keydown"]) addEventListener(event, restart);
    return () => {
      clearTimeout(timer);
      for (const event of ["pointerdown", "keydown"]) removeEventListener(event, restart);
    };
  }, [context]);

  if (gone)
    return (
      <main className="admin signin" aria-busy="true">
        <span className="spinner" role="status" aria-label="Loading" />
      </main>
    );
  return (
    <RoomContext value={context}>
      <div className="admin" aria-busy={busy > 0}>
        <header className="topbar">
          <div className="inner">
            <span className="brand">
              <Orbit />
              <span>Review</span>
            </span>
            {open.length > 1 && (
              <nav className="sections" aria-label="Sections">
                {open.map(({ id, label }) => (
                  <button key={id} aria-current={at.section === id ? "page" : undefined} onClick={() => go(id)}>
                    {id === "security" && !staff ? "Activity" : label}
                  </button>
                ))}
              </nav>
            )}
            {busy > 0 && <span className="loading" aria-hidden="true" />}
            <button
              className="link"
              onClick={async () => {
                await send({ action: "logout" }).catch(() => {});
                context.leave();
              }}
            >
              Sign out
            </button>
          </div>
        </header>
        <main className="inner" key={at.section + at.turn}>
          {at.section === "applications" && <Applications staff={staff} about={at.about} />}
          {at.section === "members" && <Members about={at.about} founder={role === "founder"} />}
          {at.section === "invitations" && <Invitations openMember={(id) => go("members", id)} />}
          {at.section === "community" && <Community />}
          {at.section === "concierge" && <Concierge />}
          {at.section === "feedback" && <Feedback openMember={(id) => go("members", id)} />}
          {at.section === "figures" && <Figures />}
          {at.section === "platform" && <Platform />}
          {at.section === "security" && (
            <Security
              staff={staff}
              reviewer={reviewer}
              openApplication={(id) => go("applications", id)}
              openMember={(id) => go("members", id)}
            />
          )}
        </main>
      </div>
    </RoomContext>
  );
}
