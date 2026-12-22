import Link from "next/link";
import type { Metadata } from "next";
import { Empty, Head } from "@/components/app/blocks";
import { ActionButton } from "@/components/app/form";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { upcomingGatherings } from "@/lib/server/feed";
import { when } from "@/lib/server/data";
import { deletePlan } from "@/lib/actions/member";
import { planKinds, planStatus } from "@/lib/platform";

export const metadata: Metadata = { title: "Plans" };

export default async function Plans({ searchParams }: { searchParams: Promise<{ view?: string; added?: string }> }) {
  const v = await requireMember("/app/plans");
  const params = await searchParams;
  const past = params.view === "past";
  const now = new Date().toISOString();
  let query = v.supabase.from("plans").select("*").order("starts_at", { ascending: !past, nullsFirst: false }).limit(100);
  query = past ? query.or(`starts_at.lt.${now},status.in.(completed,cancelled)`) : query.or(`starts_at.gte.${now},starts_at.is.null`).not("status", "in", "(completed,cancelled)");
  const [{ data: plans }, gatherings] = await Promise.all([query, past ? Promise.resolve([]) : upcomingGatherings(v, 60)]);
  type Item = { id: string; href?: string; title: string; at: string | null; sub: string; pill: string; plan?: { id: string; removable: boolean } };
  const items: Item[] = [
    ...gatherings.filter((g) => g.mine === "attending" || g.mine === "hosting").map((g) => ({ id: g.id, href: "/app/gatherings/" + g.id, title: g.title, at: g.starts_at, sub: "Gathering" + (g.area ? " · " + g.area : ""), pill: g.mine === "hosting" ? "Hosting" : "Attending" })),
    ...(plans ?? []).map((p) => ({
      id: p.id,
      href: p.concierge_request_id ? "/app/concierge/" + p.concierge_request_id : undefined,
      title: p.title,
      at: p.starts_at,
      sub: [planKinds[p.kind as keyof typeof planKinds], p.location, p.concierge_request_id ? "Arranged by the concierge" : null].filter(Boolean).join(" · "),
      pill: planStatus[p.status as keyof typeof planStatus],
      plan: { id: p.id, removable: !p.concierge_request_id },
    })),
  ].sort((a, b) => (a.at ?? "9").localeCompare(b.at ?? "9") * (past ? -1 : 1));
  return (
    <div className="page">
      <Head title="Plans" actions={<Link className="round" href="/app/plans/new" aria-label="Add a plan"><Icon name="plus" /></Link>} />
      {params.added && <p className="notice success">Added to your plans.</p>}
      <nav className="segmented" aria-label="Plans">
        <Link href="/app/plans" aria-current={!past ? "page" : undefined}>Upcoming</Link>
        <Link href="/app/plans?view=past" aria-current={past ? "page" : undefined}>Past</Link>
      </nav>
      {items.length ? (
        <ul className="list">
          {items.map((i) => (
            <li key={i.id} id={i.id}>
              <div className="row">
                <Link className="grow" href={i.href ?? "#" + i.id}>
                  <span className="name" style={{ display: "block" }}>{i.title}</span>
                  <span className="sub" style={{ display: "block" }}>{[i.at ? when(i.at) : "No date", i.sub].join(" · ")}</span>
                </Link>
                <span className={"pill" + (i.pill === "Confirmed" || i.pill === "Attending" ? " good" : "")}>{i.pill}</span>
                {i.plan?.removable && <ActionButton className="btn plain small" action={deletePlan.bind(null, i.plan.id)} confirm="Remove this plan?">Remove</ActionButton>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="plans" title={past ? "Nothing in the past yet" : "No plans yet"} action={!past && <Link className="btn primary" href="/app/plans/new">Add a plan</Link>}>
          Gatherings you're going to and plans you add yourself are kept here.
        </Empty>
      )}
    </div>
  );
}
