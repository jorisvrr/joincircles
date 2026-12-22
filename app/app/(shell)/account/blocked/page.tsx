import type { Metadata } from "next";
import { Empty, Head } from "@/components/app/blocks";
import { ActionButton } from "@/components/app/form";
import { requireMember } from "@/lib/server/viewer";
import { unblock } from "@/lib/actions/member";
import { ago } from "@/lib/server/data";

export const metadata: Metadata = { title: "Blocked members" };

export default async function Blocked() {
  const v = await requireMember("/app/account/blocked");
  const { data } = await v.supabase.rpc("my_blocks");
  return (
    <div className="page">
      <Head title="Blocked members" back={{ href: "/app/account", label: "Account" }} />
      {data?.length ? (
        <ul className="list">
          {data.map((b) => (
            <li key={b.member_id} className="row">
              <span className="grow">{b.full_name}<span className="sub" style={{ display: "block" }}>{b.handle ? "@" + b.handle + " · " : ""}blocked {ago(b.created_at).toLowerCase()}</span></span>
              <ActionButton className="btn small" action={unblock.bind(null, b.member_id)} confirm="Unblock this member? You can find each other again.">Unblock</ActionButton>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="lock" title="No one is blocked">Blocking someone hides you from each other everywhere in Circles. They aren't told.</Empty>
      )}
    </div>
  );
}
