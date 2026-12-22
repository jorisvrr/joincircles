import Link from "next/link";
import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { Icon, type IconName } from "@/components/app/icons";
import { Orbit } from "@/components/brand";
import { requireMember } from "@/lib/server/viewer";
import { ago } from "@/lib/server/data";
import { conciergeCategories, conciergeStatus } from "@/lib/platform";

export const metadata: Metadata = { title: "Concierge" };
const icons: Record<string, IconName> = { dining: "dining", stays: "stay", experiences: "sparkle", chauffeur: "car", aviation: "plane", other: "concierge" };

export default async function Concierge() {
  const v = await requireMember("/app/concierge");
  if (!v.settings.concierge)
    return (
      <div className="page soon">
        <Orbit />
        <h1>Concierge</h1>
        <em>Available soon.</em>
        <p>
          Our private concierge service is currently being prepared for members. Access will become available with the
          official release of Circles.
        </p>
      </div>
    );
  const { data: requests } = await v.supabase.from("concierge_requests").select("id, category, title, status, updated_at").order("updated_at", { ascending: false }).limit(100);
  const open = (requests ?? []).filter((r) => !["completed", "cancelled"].includes(r.status));
  const closed = (requests ?? []).filter((r) => ["completed", "cancelled"].includes(r.status));
  const Row = ({ r }: { r: NonNullable<typeof requests>[number] }) => (
    <li>
      <Link className="row" href={"/app/concierge/" + r.id}>
        <span className="round" style={{ width: 40, height: 40, background: "var(--accent-tint)", color: "var(--accent)" }}><Icon name={icons[r.category]} /></span>
        <span className="grow"><span className="name" style={{ display: "block" }}>{r.title}</span><span className="sub" style={{ display: "block" }}>{conciergeCategories[r.category as keyof typeof conciergeCategories]} · {ago(r.updated_at)}</span></span>
        <span className={"pill" + (r.status === "awaiting_member" ? " accent" : r.status === "confirmed" ? " good" : "")}>{conciergeStatus[r.status as keyof typeof conciergeStatus]}</span>
      </Link>
    </li>
  );
  return (
    <div className="page">
      <Head title="Concierge" />
      <section className="concierge-card">
        <p className="secondary" style={{ margin: 0, fontWeight: 600 }}>The Circles concierge team</p>
        <h2>What can we arrange for you?</h2>
        <nav className="services" aria-label="Ask about">
          {Object.entries(conciergeCategories).map(([key, label]) => (
            <Link key={key} href={"/app/concierge/new?category=" + key}>
              <span className="icon"><Icon name={icons[key]} /></span>
              {label}
            </Link>
          ))}
        </nav>
      </section>
      <p className="footnote" style={{ margin: "12px 4px 0" }}>
        Requests go to people on the Circles team, who reply here. Nothing is booked or paid for in the app: the team suggests options, and you accept or decline them.
      </p>
      <p className="list-label">In progress</p>
      {open.length ? <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>{open.map((r) => <Row key={r.id} r={r} />)}</ul> : <p className="card secondary">No open requests. Ask for a table, a car, a stay or something else.</p>}
      {closed.length > 0 && (
        <>
          <p className="list-label">Earlier</p>
          <ul className="list" style={{ "--inset": "68px" } as React.CSSProperties}>{closed.map((r) => <Row key={r.id} r={r} />)}</ul>
        </>
      )}
    </div>
  );
}
