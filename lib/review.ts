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
