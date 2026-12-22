import type { ReactNode } from "react";
import { Resting } from "@/components/app/blocks";
import { InboxPane } from "@/components/app/inbox-pane";
import { inboxLists } from "@/components/app/inbox";
import { requireMember } from "@/lib/server/viewer";

/** The list stays put while conversations open beside it (or, on a phone, over it). */
export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const v = await requireMember("/app/messages");
  if (!v.settings.messaging) return <Resting title="Messages" icon="messages">Messages are switched off just now. Your conversations are safe.</Resting>;
  const { main, archived } = await inboxLists(v);
  return <InboxPane main={main} archived={archived}>{children}</InboxPane>;
}
