import "server-only";
import type postgres from "postgres";
import { db } from "./database";
import type { Access, Application, Command, StaffCommand } from "../review";
import { csv } from "../review";
import { blockers, environment, launch, mailGaps } from "./config";
import { claim, deliver, type Outcome as Sent, type Person } from "./mail";
import { health } from "./health";
import { invite, noteStaffSession, staffRole, type Invited } from "./staff";

type Transaction = postgres.TransactionSql;
/** Adds to the audit log in the same transaction as the action, so neither happens without the other. */
const record = (sql: Transaction, what: string, app: string | null, about = "") =>
  sql`select intake.record(${what},${app},${about})`;
/** Binds a verified user to this transaction, if the database's own allowlist agrees. */
async function permitted(sql: Transaction, actor: string) {
  await sql`select set_config('circles.reviewer',${actor},true)`;
  const [access] =
    await sql`select intake.reviewer() as reviewer, intake.matches_environment(${environment()}) as matches`;
  return access.matches === true && access.reviewer === actor;
}
/** What someone may do here, from the database's own lists. Nothing means no access at all. */
export async function accessOf(actor: string): Promise<Access | undefined> {
  const reviewer = await db().begin((sql) => permitted(sql, actor));
  const role = await staffRole(actor);
  return reviewer || role ? { reviewer, role } : undefined;
}
/** Notes a completed sign-in. */
export async function started(actor: string, access: Access, first: boolean) {
  if (!access.reviewer) return noteStaffSession(actor);
  await db().begin(async (sql) => {
    if (!(await permitted(sql, actor))) throw new Error("Forbidden");
    if (first) await record(sql, "authenticator.added", null);
    await record(sql, "session.started", null);
  });
}
const recipient = (sql: Transaction, id: string) =>
  sql<(Person & { request_id: string })[]>`select request_id,"fullName",email,role,city,country from intake.applications where id=${id}`;

/** Sends an applicant's email again, because a reviewer asked for it. */
export async function resend(actor: string, id: string, kind: "confirmation" | "acceptance") {
  if (mailGaps().length) return { status: 502 };
  const found = await db().begin(async (sql) => {
    if (!(await permitted(sql, actor))) return 403;
    const [person] = await recipient(sql, id);
    if (!person) return 404;
    const [{ round }] = await sql`select intake.repeat_email(${id},${kind}) as round`;
    if (!round) return 409;
    await record(sql, "email.requested", id, kind === "acceptance" ? "Acceptance" : "Confirmation");
    return { person, round: round as number };
  });
  if (typeof found === "number") return { status: found };
  const outcome = await deliver(id, kind, found.round, found.person);
  return { status: outcome === "sent" ? 200 : 502 };
}

type Data = Exclude<Command["action"], "login" | "logout" | "enroll" | "verify" | "resend" | StaffCommand["action"]>;
/**
 * Runs a command. An approval reserves its acceptance email in the same transaction; the email goes
 * out only after that has been committed. Inviting straight away is a second step after the approval:
 * if it fails the approval stands, and the application offers the invitation again.
 */
export async function execute(actor: string, command: Extract<Command, { action: Data }>) {
  const now = command.action === "review" && command.status === "Approved" && command.access === "now";
  if (now && !["founder", "admin"].includes((await staffRole(actor)) ?? "")) return { status: 403 };
  const { accepted, ...result } = await transact(actor, command);
  if (command.action === "list" && result.status === 200)
    return { ...result, data: { ...(result.data as object), health: await health() } };
  if (now && result.status === 200) {
    const invited: Invited | "failed" = await invite(actor, command.id, command.cohort, true).catch(() => "failed" as const);
    return { ...result, data: { invited } };
  }
  if (!accepted) return result;
  const acceptance: Sent =
    typeof accepted === "string"
      ? accepted
      : await deliver(accepted.id, "acceptance", accepted.round, accepted.person).catch(() => "failed" as const);
  return { ...result, data: { acceptance } };
}
type Outcome = {
  status: number;
  data?: unknown;
  file?: string;
  /** After a new approval: the email to send now, or why there is none. */
  accepted?: { id: string; round: number; person: Person } | "already" | "off";
};
async function transact(
  actor: string,
  command: Extract<Command, { action: Data }>,
): Promise<Outcome> {
  return db().begin(async (sql): Promise<Outcome> => {
    if (!(await permitted(sql, actor))) return { status: 403 };
    switch (command.action) {
      case "activity": {
        const rows =
          await sql`select l.id::text,l.at,l.actor,l.action,l.application_id,l.detail,a."fullName" as name
          from intake.audit l left join intake.applications a on a.id=l.application_id
          order by l.id desc limit 51 offset ${command.page * 50}`;
        return {
          status: 200,
          data: { items: rows.slice(0, 50), me: actor, more: rows.length > 50 },
        };
      }
      case "detail": {
        const [app] =
          await sql`select (to_jsonb(a)-'fingerprint'-'request_id') || jsonb_build_object('version',to_jsonb(updated_at)) as record from intake.applications a where id=${command.id}`;
        if (!app) return { status: 404 };
        const history =
          await sql`select * from intake.history where application_id=${command.id} order by created_at desc`;
        const emails =
          await sql`select kind,state,updated_at from intake.emails where application_id=${command.id}`;
        await record(sql, "application.opened", command.id);
        return { status: 200, data: { app: app.record, history, emails } };
      }
      case "review": {
        const [before] = await sql`select status from intake.applications where id=${command.id}`;
        const [result] =
          await sql`select intake.review(${command.id},${command.version},${command.status},${command.note}) as ok`;
        if (result.ok)
          await record(
            sql,
            "application.reviewed",
            command.id,
            "Status " + command.status + (command.note ? ", with a note" : ""),
          );
        if (!result.ok) return { status: 409 };
        if (command.status !== "Approved" || before.status === "Approved") return { status: 200 };
        if (command.access !== "later") return { status: 200 };
        if (mailGaps().length) return { status: 200, accepted: "off" };
        const [person] = await recipient(sql, command.id);
        const mine = await claim(sql, person.request_id, "acceptance");
        return { status: 200, accepted: mine ? { ...mine, person } : "already" };
      }
      case "delete": {
        const result =
          await sql`delete from intake.applications where id=${command.id} and updated_at=${command.version} returning id`;
        if (result.length) await record(sql, "application.deleted", command.id);
        return { status: result.length ? 200 : 409 };
      }
      default: {
        const f = command.filters;
        // Every filter except status: the status tabs show counts for the current search.
        const scope = sql`where (strpos(lower("fullName"),lower(${f.search}))>0 or strpos(email,lower(${f.search}))>0)
     and strpos(lower(concat_ws(', ',city,region,country)),lower(${f.location}))>0
     ${f.industry ? sql`and industries @> array[${f.industry}]::text[]` : sql``}
     ${f.role ? sql`and role=${f.role}` : sql``}
     ${f.source ? sql`and source=${f.source}` : sql``}`;
        const where = sql`${scope} ${f.status ? sql`and status=${f.status}` : sql``}`;
        if (command.action === "export") {
          const rows = await sql<
            { entry: Application }[]
          >`select (to_jsonb(a)-'fingerprint'-'request_id') as entry from intake.applications a ${where} order by created_at desc,id limit 150 offset ${command.batch * 150}`;
          await record(sql, "applications.exported", null, rows.length + (rows.length === 1 ? " application" : " applications"));
          return { status: 200, file: csv(rows.map((row) => row.entry)) };
        }
        const byStatus =
          await sql`select status::text as status,count(*)::int as count from intake.applications ${scope} group by status`;
        const total = f.status
          ? (byStatus.find((r) => r.status === f.status)?.count ?? 0)
          : byStatus.reduce((sum, r) => sum + r.count, 0);
        const distribution =
          await sql`select interest,count(*)::int as count from intake.applications,unnest(benefits) as interest ${where} group by interest order by count desc, interest`;
        const items =
          await sql`select id,"fullName",email,city,region,country,role,status,source,created_at,
            exists(select from intake.emails e where e.application_id=applications.id and e.kind<>'notification' and e.state in ('bounced','complained')) as undelivered
            from intake.applications ${where} order by created_at desc,id limit 25 offset ${command.page * 25}`;
        const counts = Object.fromEntries(byStatus.map((r) => [r.status, r.count]));
        return {
          status: 200,
          data: { items, total, distribution, counts, waiting: blockers(), mail: mailGaps(), launch: launch() },
        };
      }
    }
  });
}
