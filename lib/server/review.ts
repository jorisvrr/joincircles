import "server-only";
import { db } from "./database";
import type { Application, Command } from "../review";
import { csv } from "../review";
import { environment } from "./config";
import { isStaffCommand, staff } from "./staff";
export async function execute(actor: string, command: Command) {
  return db().begin(async (sql) => {
    await sql`select set_config('circles.reviewer',${actor},true), set_config('circles.actor',${actor},true)`;
    const [access] =
      await sql`select intake.reviewer() as reviewer, intake.matches_environment(${environment()}) as matches, admin.whoami() as role`;
    if (!access.matches) return { status: 403 };
    const reviewer = access.reviewer === actor;
    // Platform commands check the staff role in the database; applications need a reviewer.
    if (isStaffCommand(command)) return staff(sql, command);
    if (command.action === "login")
      return reviewer || access.role
        ? { status: 200, data: { ok: true, reviewer, role: access.role ?? null } }
        : { status: 403 };
    if (!reviewer) return { status: 403 };
    switch (command.action) {
      case "logout":
        return { status: 200 };
      case "detail": {
        const [app] =
          await sql`select (to_jsonb(a)-'fingerprint'-'request_id') || jsonb_build_object('version',to_jsonb(updated_at)) as record from intake.applications a where id=${command.id}`;
        if (!app) return { status: 404 };
        const history =
          await sql`select * from intake.history where application_id=${command.id} order by created_at desc`;
        return { status: 200, data: { app: app.record, history } };
      }
      case "review": {
        const [result] =
          await sql`select intake.review(${command.id},${command.version},${command.status},${command.note}) as ok`;
        return { status: result.ok ? 200 : 409 };
      }
      case "delete": {
        const result =
          await sql`delete from intake.applications where id=${command.id} and updated_at=${command.version} returning id`;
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
        return { status: 200, data: { items, total, distribution, counts } };
      }
    }
  });
}
