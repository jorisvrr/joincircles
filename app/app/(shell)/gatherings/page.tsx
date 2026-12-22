import Link from "next/link";
import type { Metadata } from "next";
import { Empty, Head, Resting } from "@/components/app/blocks";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { upcomingGatherings } from "@/lib/server/feed";
import { when } from "@/lib/server/data";
import { gatheringCategories } from "@/lib/platform";

export const metadata: Metadata = { title: "Gatherings" };
const label: Record<string, string> = { hosting: "Hosting", attending: "Attending", invited: "Invited", requested: "Requested" };

export default async function Gatherings() {
  const v = await requireMember("/app/gatherings");
  if (!v.settings.gatherings) return <Resting title="Gatherings" icon="calendar">Gatherings are switched off just now. Nothing has been cancelled.</Resting>;
  const all = await upcomingGatherings(v, 60);
  const mine = all.filter((g) => g.mine && label[g.mine]);
  const discover = all.filter((g) => !g.mine);
  const Row = ({ g }: { g: (typeof all)[number] }) => (
    <li>
      <Link className="row" href={"/app/gatherings/" + g.id}>
        <span className="grow">
          <span className="name serif" style={{ display: "block", fontSize: 19, fontWeight: 400 }}>{g.title}</span>
          <span className="sub" style={{ display: "block" }}>{[when(g.starts_at), g.area, gatheringCategories[g.category as keyof typeof gatheringCategories]].filter(Boolean).join(" · ")}</span>
        </span>
        {g.mine && label[g.mine] && <span className={"pill" + (g.mine === "invited" ? " accent" : "")}>{label[g.mine]}</span>}
        <span className="chev"><Icon name="chevron" /></span>
      </Link>
    </li>
  );
  return (
    <div className="page">
      <Head title="Gatherings" back={{ href: "/app/network", label: "Network" }} actions={<Link className="round" href="/app/gatherings/new" aria-label="Create a gathering"><Icon name="plus" /></Link>} />
      <p className="list-label">Yours</p>
      {mine.length ? <ul className="list">{mine.map((g) => <Row key={g.id} g={g} />)}</ul> : <p className="card secondary">Gatherings you host, join or are invited to appear here.</p>}
      <p className="list-label">Open to you</p>
      {discover.length ? (
        <ul className="list">{discover.map((g) => <Row key={g.id} g={g} />)}</ul>
      ) : (
        <Empty icon="calendar" title="Nothing to discover yet" action={<Link className="btn primary" href="/app/gatherings/new">Host one</Link>}>
          Gatherings shared with all members, your connections or your communities appear here.
        </Empty>
      )}
    </div>
  );
}
