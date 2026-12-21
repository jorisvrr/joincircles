"use client";
/** What the sections of the review room share: sending commands, dates, labels and small pieces. */
import { createContext, use, useCallback, useState } from "react";
import { Orbit } from "@/components/brand";
import type { Command } from "@/lib/review";
import { Refusal, send } from "./send";

export const RoomContext = createContext<{
  /** Clears the screen and lets the server decide what to show instead. */
  leave: () => void;
  /** Counts commands under way, for the line under the top bar. */
  working: (change: 1 | -1) => void;
}>({ leave() {}, working() {} });

export const errors: Record<number, string> = {
  400: "Check the form and try again.",
  401: "Sign in with an authorised account.",
  403: "Your role doesn’t allow this.",
  404: "This no longer exists.",
  409: "This changed in the meantime. Reopen it before making changes.",
  413: "This request is too large.",
  429: "Too many attempts. Please wait 15 minutes before trying again.",
  502: "The email couldn’t go out. Try again later.",
  503: "The service is unavailable. Please try again.",
};
export type Message = { ok: boolean; text: string } | undefined;

/** Runs commands for one section, one message at a time. `undefined` means it was refused. */
export function useRunner() {
  const { leave, working } = use(RoomContext);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const run = useCallback(
    /** `done` is what to say when it worked. Without it, the last message stays: for reloads. */
    async <T,>(command: Command, done?: string): Promise<T | undefined> => {
      setBusy(true);
      working(1);
      try {
        const data = (await (await send(command)).json()) as T;
        if (done) setMessage({ ok: true, text: done });
        return data;
      } catch (error) {
        const status = error instanceof Refusal ? error.status : 0;
        if (status === 401) leave();
        else
          setMessage({
            ok: false,
            text:
              (error as Error)?.message && status
                ? (error as Error).message.replace(/([^.!?])$/, "$1.")
                : (errors[status] ?? "No connection. Please try again."),
          });
        return undefined;
      } finally {
        setBusy(false);
        working(-1);
      }
    },
    [leave, working],
  );
  return { busy, message, setMessage, run };
}

export function Banner({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className="banner" role={message.ok ? "status" : "alert"} data-tone={message.ok ? "ok" : "error"}>
      {message.text}
    </p>
  );
}

const timeZone = "Europe/Amsterdam";
const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone,
});
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone });
const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
/** Date and time in Amsterdam, or a dash. */
export const at = (value?: string | null) => (value ? stamp.format(new Date(value)) : "—");
export const on = (value?: string | null) => (value ? day.format(new Date(value)) : "—");
export function ago(value: string) {
  const days = Math.round((new Date(value).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "Today";
  if (days > -7) return relative.format(days, "day").replace(/^./, (c) => c.toUpperCase());
  return on(value);
}
export const membership = (number: number) => String(number).padStart(6, "0");

export const memberLabel: Record<string, string> = {
  invited: "Invited",
  onboarding: "Setting up",
  active: "Active",
  suspended: "Suspended",
  revoked: "Revoked",
};
/** Where someone stopped while setting up. */
export const stepLabel: Record<string, string> = {
  name: "Name and username",
  photo: "Photo",
  place: "Location",
  work: "Work",
  about: "Introduction",
  interests: "Interests",
  links: "Links",
  preferences: "Preferences",
  card: "Membership card",
};
export const emailLabel: Record<string, string> = {
  sending: "Sending",
  sent: "Sent",
  delayed: "Delayed",
  delivered: "Delivered",
  failed: "Couldn’t be sent",
  bounced: "Address refused it",
  complained: "Marked as spam",
};

export function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className="pill" data-tone={tone}>
      {children}
    </span>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <Orbit />
      <h2>{title}</h2>
      <p className="muted">{text}</p>
    </div>
  );
}
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button type="button" key={id || "all"} aria-pressed={value === id} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
export function Pager({
  page,
  more,
  labels = ["Previous", "Next"],
  turn,
}: {
  page: number;
  more: boolean;
  labels?: [string, string];
  turn: (page: number) => void;
}) {
  if (!page && !more) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <button className="button button-secondary small" disabled={!page} onClick={() => turn(page - 1)}>
        {labels[0]}
      </button>
      <button className="button button-secondary small" disabled={!more} onClick={() => turn(page + 1)}>
        {labels[1]}
      </button>
    </nav>
  );
}
/** The group of testers someone belongs to, with the groups that exist as suggestions. */
export function Cohort({ value = "", list = [] }: { value?: string; list?: string[] }) {
  return (
    <label className="control">
      <span>Group (optional)</span>
      <input name="cohort" maxLength={40} defaultValue={value} placeholder="First testers" list="cohorts" autoComplete="off" />
      <datalist id="cohorts">
        {list.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  );
}
