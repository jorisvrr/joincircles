import { z } from "zod";
import type { Problem } from "./problems";
import {
  statuses,
  industries,
  roles,
  sources,
  type Answers,
  keys,
  labels,
  display,
} from "./application";
export const filters = z.strictObject({
  search: z.string().trim().max(254),
  location: z.string().trim().max(100),
  industry: z.union([z.literal(""), z.enum(industries)]),
  role: z.union([z.literal(""), z.enum(roles)]),
  source: z.union([z.literal(""), z.enum(sources)]),
  status: z.union([z.literal(""), z.enum(statuses)]),
});
export type Filters = z.output<typeof filters>;
export const empty: Filters = {
  search: "",
  location: "",
  industry: "",
  role: "",
  source: "",
  status: "",
};
const target = { id: z.uuid(), version: z.string().datetime({ offset: true }) };

/* ── The member platform: membership, invitations, settings, moderation and figures ── */
const words = (max: number) => z.string().trim().max(max).regex(/^[^\0]*$/);
const required = (max: number) => words(max).min(1);
const when = z.union([z.literal(""), z.string().datetime({ offset: true })]);
const page = z.int().min(0).max(10000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** How long a new invitation link works. */
const linkDays = z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(14), z.literal(30)]);
/** The group of testers someone belongs to, such as "First testers". Empty for none. */
const cohort = words(40);
export const memberStatuses = ["invited", "onboarding", "active", "suspended", "revoked"] as const;
export const conciergeStatuses = [
  "submitted",
  "under_review",
  "awaiting_member",
  "confirmed",
  "completed",
  "cancelled",
] as const;
export const reportStatuses = ["open", "reviewing", "actioned", "dismissed"] as const;
export const feedbackStatuses = ["new", "planned", "in_progress", "resolved", "declined"] as const;
export const priorities = ["low", "normal", "high"] as const;
export const staffRoles = ["admin", "moderator", "concierge"] as const;
/** The switches in the review room. The database holds the same list and enforces every one. */
export const switches = [
  "beta",
  "member_access",
  "invitations",
  "applications",
  "maintenance",
  "feed",
  "discovery",
  "messaging",
  "gatherings",
  "concierge",
  "survey",
] as const;
export type Switch = (typeof switches)[number];

/** Commands that act on the platform. They need a staff role; the intake commands need a reviewer. */
const staffCommands = [
  z.strictObject({ action: z.literal("overview") }),
  z.strictObject({ action: z.literal("history"), page }),
  z.strictObject({ action: z.literal("account"), id: z.uuid() }),
  z.strictObject({ action: z.literal("invitations") }),
  z.strictObject({ action: z.literal("invite"), id: z.uuid(), cohort, send: z.boolean(), days: linkDays.optional() }),
  /* A link for anyone: with an address only that address can accept it, without one whoever confirms one first. */
  /* Sending it needs the address: the database refuses that combination without one. */
  z.strictObject({
    action: z.literal("invite-person"),
    email: z.union([z.literal(""), z.email().max(254)]),
    name: words(120),
    cohort,
    send: z.boolean(),
    days: linkDays.optional(),
  }),
  z.strictObject({ action: z.literal("invitation-for"), id: z.uuid() }),
  z.strictObject({ action: z.literal("renew-invitation"), invitation: z.uuid(), send: z.boolean(), days: linkDays.optional() }),
  z.strictObject({ action: z.literal("revoke-invitation"), invitation: z.uuid() }),
  z.strictObject({ action: z.literal("reissue"), member: z.uuid(), send: z.boolean() }),
  z.strictObject({ action: z.literal("withdraw-code"), member: z.uuid() }),
  z.strictObject({
    action: z.literal("members"),
    search: words(120),
    status: z.union([z.literal(""), z.enum(memberStatuses)]),
    page,
    designation: z.enum(["", "member", "founder", "affiliate"]).default(""),
    verified: z.enum(["", "yes", "no"]).default(""),
  }),
  z.strictObject({ action: z.literal("member"), member: z.uuid() }),
  z.strictObject({
    action: z.literal("member-status"),
    member: z.uuid(),
    change: z.enum(["suspend", "reinstate", "revoke"]),
    note: required(2000),
  }),
  z.strictObject({ action: z.literal("describe-member"), member: z.uuid(), cohort, test: z.boolean() }),
  z.strictObject({ action: z.literal("member-verified"), member: z.uuid(), verified: z.boolean(), note: words(500) }),
  z.strictObject({
    action: z.literal("member-designation"),
    member: z.uuid(),
    designation: z.enum(["member", "affiliate"]),
    note: words(500),
  }),
  z.strictObject({
    action: z.literal("member-role"),
    member: z.uuid(),
    role: z.union([z.literal(""), z.enum(staffRoles)]),
  }),
  z.strictObject({ action: z.literal("reports"), status: z.union([z.literal(""), z.enum(reportStatuses)]) }),
  z.strictObject({
    action: z.literal("resolve-report"),
    report: z.uuid(),
    outcome: z.enum(["reviewing", "actioned", "dismissed"]),
    note: words(1000),
  }),
  z.strictObject({ action: z.literal("remove-content"), report: z.uuid(), note: required(1000) }),
  z.strictObject({ action: z.literal("gatherings"), upcoming: z.boolean() }),
  z.strictObject({ action: z.literal("cancel-gathering"), gathering: z.uuid(), note: required(500) }),
  z.strictObject({ action: z.literal("concierge"), status: z.union([z.literal(""), z.enum(conciergeStatuses)]) }),
  z.strictObject({ action: z.literal("concierge-request"), request: z.uuid() }),
  z.strictObject({ action: z.literal("concierge-reply"), request: z.uuid(), body: required(4000) }),
  z.strictObject({
    action: z.literal("concierge-status"),
    request: z.uuid(),
    status: z.enum(conciergeStatuses),
    note: words(1000),
  }),
  z.strictObject({
    action: z.literal("concierge-propose"),
    request: z.uuid(),
    title: required(120),
    details: words(2000),
    starts: when,
    ends: when,
    location: words(200),
  }),
  z.strictObject({ action: z.literal("concierge-withdraw"), proposal: z.uuid() }),
  z.strictObject({ action: z.literal("concierge-note"), request: z.uuid(), body: required(2000) }),
  z.strictObject({ action: z.literal("settings") }),
  z.strictObject({ action: z.literal("change-setting"), setting: z.enum(switches), value: z.boolean() }),
  z.strictObject({ action: z.literal("invitation-days"), days: z.int().min(1).max(30) }),
  z.strictObject({ action: z.literal("announcements") }),
  z.strictObject({ action: z.literal("announce"), title: required(120), body: required(4000), cohort, email: z.boolean() }),
  z.strictObject({ action: z.literal("withdraw-announcement"), announcement: z.uuid() }),
  z.strictObject({
    action: z.literal("feedback"),
    status: z.union([z.literal(""), z.literal("open"), z.enum(feedbackStatuses)]),
    kind: z.union([z.literal(""), z.enum(["general", "bug", "idea", "usability", "survey"])]),
  }),
  z.strictObject({
    action: z.literal("update-feedback"),
    feedback: z.uuid(),
    status: z.enum(feedbackStatuses),
    priority: z.enum(priorities),
    kind: z.enum(["general", "bug", "idea", "usability", "survey"]),
    note: words(2000),
  }),
  z.strictObject({ action: z.literal("operations") }),
  z.strictObject({ action: z.literal("signins"), page }),
  z.strictObject({ action: z.literal("figures"), since: date, until: date }),
] as const;
const staffCommand = z.discriminatedUnion("action", staffCommands);
export type StaffCommand = z.output<typeof staffCommand>;
const staffActions = new Set<string>(staffCommands.map((c) => c.shape.action.value));
export const isStaffCommand = (command: { action: string }): command is StaffCommand =>
  staffActions.has(command.action);
export const commands = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("login"),
    email: z.email().max(254),
    password: z.string().min(1).max(512),
  }),
  z.strictObject({ action: z.literal("logout") }),
  /* The second step of signing in: set up an authenticator app once, then a code every time. */
  z.strictObject({ action: z.literal("enroll") }),
  z.strictObject({ action: z.literal("verify"), code: z.string().regex(/^\d{6}$/) }),
  z.strictObject({ action: z.literal("activity"), page: z.int().min(0).max(10000) }),
  z.strictObject({
    action: z.literal("resend"),
    id: z.uuid(),
    kind: z.enum(["confirmation", "acceptance"]),
  }),
  z.strictObject({
    action: z.literal("list"),
    filters,
    page: z.int().min(0).max(100000),
  }),
  z.strictObject({
    action: z.literal("export"),
    filters,
    batch: z.int().min(0).max(100000),
  }),
  z.strictObject({ action: z.literal("detail"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("review"),
    ...target,
    status: z.enum(statuses),
    note: words(3000),
    /** What an approval does: access later (with the acceptance email), an invitation now, or nothing yet. */
    access: z.enum(["later", "now", "silent"]).default("later"),
    cohort: cohort.default(""),
  }),
  z.strictObject({
    action: z.literal("delete"),
    ...target,
    confirm: z.literal("DELETE"),
  }),
  ...staffCommands,
]);
export type Command = z.output<typeof commands>;
/** What the signed-in person may use here. */
export type Access = { reviewer: boolean; role: string | null };
export type Application = Answers & {
  id: string;
  status: (typeof statuses)[number];
  created_at: string;
  version: string;
  form_version: number;
  notice_version: string;
  acknowledged_at: string;
  marketing: boolean;
};
export type Detail = {
  app: Application;
  emails: {
    kind: "confirmation" | "notification" | "acceptance";
    state: "sending" | "sent" | "failed" | "delayed" | "delivered" | "bounced" | "complained";
    updated_at: string;
  }[];
  history: {
    id: string;
    reviewer: string;
    created_at: string;
    previous: string;
    status: string;
    note: string;
  }[];
};
export type Results = {
  total: number;
  items: (Application & { undelivered: boolean })[];
  distribution: { interest: string; count: number }[];
  /** Applications per status for the current filters, ignoring the status filter. */
  counts: Partial<Record<(typeof statuses)[number], number>>;
  /** Settings that keep the application form closed, by name. Empty while it is open. */
  waiting: string[];
  /** Settings the emails still need, by name. */
  mail: string[];
  /** When access opens, as the acceptance email says it. */
  launch: string;
  /** Backups and monitoring: settings still needed, problems found, and when it last worked. */
  health: {
    gaps: string[];
    problems: Problem[];
    checked: string | null;
    backup: string | null;
  };
};
export type Activity = {
  items: {
    id: string;
    at: string;
    actor: string | null;
    action: string;
    application_id: string | null;
    detail: string;
    name: string | null;
  }[];
  me: string;
  more: boolean;
};
export const PAGE = 25;
export const BATCH = 150;
export function csvCell(input: unknown) {
  const value = display(input).replace(/[\r\n\t]+/g, " ");
  const prefix = /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/u.test(value) ? "\t" : "";
  return '"' + prefix + value.replaceAll('"', '""') + '"';
}
export function csv(rows: Application[]) {
  const columns: (keyof Application)[] = [
    "id",
    "created_at",
    "status",
    ...keys,
    "form_version",
    "notice_version",
    "acknowledged_at",
    "marketing",
  ];
  const header = columns.map((k) => labels[k as keyof Answers] || k);
  return (
    "\uFEFF" +
    [header, ...rows.map((row) => columns.map((k) => row[k]))]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n")
  );
}
