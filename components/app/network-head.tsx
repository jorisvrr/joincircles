import Link from "next/link";
import { Head } from "./blocks";
import { Icon } from "./icons";
import type { Viewer } from "@/lib/server/viewer";

/** The title and three parts of Network: what is shared, who is here, and who is waiting for an answer. */
export async function NetworkHead({ v, view }: { v: Viewer; view: "activity" | "members" | "requests" }) {
  const { count } = await v.supabase.from("connections").select("id", { count: "exact", head: true }).eq("addressee", v.id).eq("status", "pending");
  const tabs = [["activity", "Activity", "/app/network"], ["members", "Members", "/app/network/members"], ["requests", "Requests" + (count ? ` (${count})` : ""), "/app/network/requests"]];
  return (
    <>
      <Head
        title="Network"
        actions={
          <>
            <Link className="round" href="/app/gatherings" aria-label="Gatherings"><Icon name="calendar" /></Link>
            <Link className="round" href="/app/network?compose=1" aria-label="New post"><Icon name="compose" /></Link>
          </>
        }
      />
      <nav className="segmented" aria-label="Network">
        {tabs.map(([key, label, href]) => (
          <Link key={key} href={href} aria-current={view === key ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </>
  );
}
