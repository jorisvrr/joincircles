import { LiveProvider } from "@/components/app/live";
import { Sidebar, TabBar } from "@/components/app/nav";
import { platform } from "@/lib/server/platform";
import { requireMember } from "@/lib/server/viewer";
import { photoUrl } from "@/lib/server/data";
import { MarkHints } from "@/components/app/blocks";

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
        <Sidebar
          beta={v.settings.beta}
          name={v.profile.full_name}
          handle={v.profile.handle}
          avatar={v.profile.avatar_path ? photoUrl("avatars", v.profile.avatar_path) : undefined}
          concierge={v.settings.concierge}
        />
        <main id="main">{children}</main>
        <TabBar />
        <MarkHints />
      </div>
    </LiveProvider>
  );
}
