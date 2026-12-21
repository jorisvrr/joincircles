import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { ActionForm } from "@/components/app/form";
import { PushToggle } from "@/components/app/interactive";
import { requireMember } from "@/lib/server/viewer";
import { vapid } from "@/lib/server/platform";
import { updateSettings } from "@/lib/actions/member";

export const metadata: Metadata = { title: "Notifications and messages" };

export default async function Settings() {
  const v = await requireMember("/app/account/settings");
  const { data: s } = await v.supabase.from("member_settings").select("*").maybeSingle();
  const on = (value?: boolean) => value ?? true;
  return (
    <div className="page">
      <Head title="Notifications and messages" back={{ href: "/app/account", label: "Account" }} />
      <ActionForm action={updateSettings} submit="Save">
        <label className="field">
          <span>Who can start a conversation with you</span>
          <select name="message_audience" defaultValue={s?.message_audience ?? "connections"}>
            <option value="connections">Only my connections</option>
            <option value="requests">Also members I share a community or gathering with, as a request</option>
          </select>
          <small className="hint">A request's text stays hidden until you accept it.</small>
        </label>
        <fieldset className="field">
          <legend>Notify me about</legend>
          <div className="stack" style={{ gap: 10 }}>
            {[
              ["notify_network", "Network: connections, mentions, replies, message requests", s?.notify_network],
              ["notify_gatherings", "Gatherings: invitations, requests, changes", s?.notify_gatherings],
              ["notify_concierge", "Concierge: replies and suggestions", s?.notify_concierge],
              ["notify_travel", "Travel", s?.notify_travel],
            ].map(([name, label, value]) => (
              <label className="check" key={name as string}>
                <input type="checkbox" name={name as string} defaultChecked={on(value as boolean | undefined)} />
                <span>{label as string}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>Previews on this device's lock screen</span>
          <select name="preview" defaultValue={s?.preview ?? "general"}>
            <option value="general">Hide details (“Something new in your network”)</option>
            <option value="full">Show who it's from (never message text)</option>
          </select>
        </label>
      </ActionForm>
      <section className="section card">
        <h2 className="title3">Push notifications</h2>
        <PushToggle publicKey={vapid()?.publicKey ?? null} enabled={!!s?.push} />
      </section>
    </div>
  );
}
