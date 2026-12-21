import "server-only";
import type postgres from "postgres";
import { db } from "./database";
import type { Application, Command } from "../review";
import { csv } from "../review";
import { blockers, environment, mailGaps } from "./config";
import { mail } from "./mail";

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
export async function isReviewer(actor: string) {
  return db().begin((sql) => permitted(sql, actor));
}
/** Notes a completed sign-in. */
export async function started(actor: string, first: boolean) {
  await db().begin(async (sql) => {
    if (!(await permitted(sql, actor))) throw new Error("Forbidden");
    if (first) await record(sql, "authenticator.added", null);
    await record(sql, "session.started", null);
  });
}
/** Tries the applicant's confirmation again when it didn't go out. */
export async function resend(actor: string, id: string) {
  const app = await db().begin(async (sql) => {
    if (!(await permitted(sql, actor))) return null;
    const [row] = await sql`select request_id,"fullName",email,role,city,country from intake.applications where id=${id}`;
    if (row) await record(sql, "email.requested", id);
    return row ?? undefined;
  });
  if (!app) return { status: app === null ? 403 : 404 };
  const { request_id, ...person } = app as unknown as { request_id: string } & Parameters<typeof mail>[1];
  return { status: (await mail(request_id, person, ["confirmation"])) ? 200 : 502 };
}

type Data = Exclude<Command["action"], "login" | "logout" | "enroll" | "verify" | "resend">;
export async function execute(
  actor: string,
  command: Extract<Command, { action: Data }>,
) {
  return db().begin(async (sql) => {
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
        const [result] =
          await sql`select intake.review(${command.id},${command.version},${command.status},${command.note}) as ok`;
        if (result.ok)
          await record(
            sql,
            "application.reviewed",
            command.id,
            "Status " + command.status + (command.note ? ", with a note" : ""),
          );
        return { status: result.ok ? 200 : 409 };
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
     and strpos(lower(city||', '||country),lower(${f.location}))>0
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
          await sql`select id,"fullName",email,city,country,role,status,source,created_at from intake.applications ${where} order by created_at desc,id limit 25 offset ${command.page * 25}`;
        const counts = Object.fromEntries(byStatus.map((r) => [r.status, r.count]));
        return { status: 200, data: { items, total, distribution, counts, waiting: blockers(), mail: mailGaps() } };
      }
    }
  });
}
