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

/* ── The member platform: membership, community, concierge and figures ── */
const words = (max: number) => z.string().trim().max(max).regex(/^[^\0]*$/);
const required = (max: number) => words(max).min(1);
const when = z.union([z.literal(""), z.string().datetime({ offset: true })]);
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
/** Commands that act on the platform. They need a staff role; the intake commands need a reviewer. */
export const staffActions = [
  "whoami",
  "overview",
  "history",
  "invitation",
  "invite",
  "revoke-invitation",
  "members",
  "member",
  "member-status",
  "reports",
  "resolve-report",
  "remove-content",
  "gatherings",
  "cancel-gathering",
  "concierge",
  "concierge-request",
  "concierge-reply",
  "concierge-status",
  "concierge-propose",
  "concierge-withdraw",
  "concierge-note",
] as const;
const staffCommands = [
  z.strictObject({ action: z.literal("whoami") }),
  z.strictObject({ action: z.literal("overview") }),
  z.strictObject({ action: z.literal("history"), page: z.int().min(0).max(10000) }),
  z.strictObject({ action: z.literal("invitation"), id: z.uuid() }),
  z.strictObject({ action: z.literal("invite"), id: z.uuid() }),
  z.strictObject({ action: z.literal("revoke-invitation"), member: z.uuid() }),
  z.strictObject({
    action: z.literal("members"),
    search: words(120),
    status: z.union([z.literal(""), z.enum(memberStatuses)]),
    page: z.int().min(0).max(10000),
  }),
  z.strictObject({ action: z.literal("member"), member: z.uuid() }),
  z.strictObject({
    action: z.literal("member-status"),
    member: z.uuid(),
    change: z.enum(["suspend", "reinstate", "revoke"]),
    note: required(2000),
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
] as const;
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
    note: z
      .string()
      .trim()
      .max(3000)
      .regex(/^[^\0]*$/),
  }),
  z.strictObject({
    action: z.literal("delete"),
    ...target,
    confirm: z.literal("DELETE"),
  }),
  ...staffCommands,
]);
export type Command = z.output<typeof commands>;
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
