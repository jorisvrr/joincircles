import { LiveProvider } from "@/components/app/live";
import { Sidebar, TabBar } from "@/components/app/nav";
import { platform } from "@/lib/server/platform";
import { requireMember } from "@/lib/server/viewer";

export default async function Shell({ children }: { children: React.ReactNode }) {
  const v = await requireMember();
  const config = platform()!;
  const [{ count }, { data: unread }] = await Promise.all([
    v.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    v.supabase.rpc("unread_messages"),
    v.supabase.rpc("note_activity", { what: "open" }),
  ]);
  return (
    <LiveProvider
      url={config.url}
      publishableKey={config.key}
      me={v.id}
      unread={{ notifications: (count ?? 0) > 0, messages: (unread ?? 0) > 0 }}
    >
      <div className="shell">
        <Sidebar beta={v.settings.beta} />
        <main id="main">{children}</main>
        <TabBar />
      </div>
    </LiveProvider>
  );
}
