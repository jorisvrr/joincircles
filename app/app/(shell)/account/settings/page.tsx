import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { NotificationFields } from "@/components/app/preferences";
import { PushToggle } from "@/components/app/interactive";
import { requireMember } from "@/lib/server/viewer";
import { vapid } from "@/lib/server/platform";
import { updateSettings } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Notifications and messages" };

export default async function Settings() {
  const v = await requireMember("/app/account/settings");
  const { data: s } = await v.supabase.from("member_settings").select("*").maybeSingle();
  return (
    <div className="page">
      <Head title="Notifications and messages" back={{ href: "/app/account", label: "Account" }} />
      <ActionForm action={updateSettings} submit="Save">
        <NotificationFields settings={s} />
        <label className="field">
          <span>Push notifications say</span>
          <select name="preview" defaultValue={s?.preview ?? "general"}>
            <option value="general">What kind of news it is (“Something new in your network”)</option>
            <option value="full">Also who it's from, never the message itself</option>
          </select>
        </label>
      </ActionForm>
      <section className="section card">
        <h2 className="title3">Push notifications on this device</h2>
        <PushToggle publicKey={vapid()?.publicKey ?? null} enabled={!!s?.push} />
      </section>
    </div>
  );
}
