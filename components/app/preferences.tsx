import type { Tables } from "@/lib/database.types";
import { notificationKinds } from "@/lib/platform";

/** Who may write, and what a member hears about. In settings and while setting up. */
export function NotificationFields({ settings: s }: { settings: Tables<"member_settings"> | null }) {
  return (
    <>
      <label className="field">
        <span>Who can start a conversation with you</span>
        <select name="message_audience" defaultValue={s?.message_audience ?? "connections"}>
          <option value="connections">Only my connections</option>
          <option value="requests">Also members I share something with, as a request</option>
        </select>
        <small className="hint">A request from someone you share a community or gathering with. Its text stays hidden until you accept.</small>
      </label>
      <fieldset className="field">
        <legend>Notify me about</legend>
        <div className="switches">
          {Object.entries(notificationKinds).map(([name, label]) => (
            <label className="switch" key={name}>
              <span>{label}</span>
              <input type="checkbox" role="switch" name={name} defaultChecked={s?.[name as keyof typeof notificationKinds] ?? true} />
            </label>
          ))}
          <label className="switch">
            <span>
              Email me when something has waited
              <small>One short email, at most once a day, without names or messages</small>
            </span>
            <input type="checkbox" role="switch" name="email_updates" defaultChecked={s?.email_updates ?? false} />
          </label>
        </div>
      </fieldset>
    </>
  );
}
