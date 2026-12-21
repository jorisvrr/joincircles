import "server-only";
import { sendNotification } from "web-push";
import { serviceClient } from "./supabase";
import { vapid } from "./platform";

/**
 * Web Push. Payloads carry a general line and a link: never message text, never names unless the
 * member chose full previews, and never anything from a private gathering or concierge request.
 * Runs after the action that created the notification, so it never delays the member.
 */
const general: Record<string, string> = {
  network: "Something new in your network",
  gatherings: "An update about a gathering",
  concierge: "Your concierge has replied",
  travel: "A travel update",
  membership: "News about your membership",
};
const detailed: Record<string, string> = {
  "connection.request": "wants to connect",
  "connection.accepted": "accepted your connection",
  "post.mention": "mentioned you",
  "comment.mention": "mentioned you",
  "post.comment": "replied to your post",
  "message.request": "sent you a message request",
  "gathering.invited": "invited you to a gathering",
  "gathering.request": "asked to join your gathering",
  "gathering.accepted": "confirmed your place",
  "gathering.joined": "is coming to your gathering",
};

async function send(memberIds: string[], build: (member: string, preview: string) => { title: string; body: string; url: string } | null) {
  const keys = vapid();
  if (!keys || !memberIds.length) return;
  const admin = serviceClient();
  const [{ data: subs }, { data: settings }] = await Promise.all([
    admin.from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth").in("member_id", memberIds),
    admin.from("member_settings").select("member_id, push, preview").in("member_id", memberIds),
  ]);
  const wants = new Map((settings ?? []).filter((s) => s.push).map((s) => [s.member_id, s.preview]));
  await Promise.all(
    (subs ?? [])
      .filter((s) => wants.has(s.member_id))
      .map(async (s) => {
        const payload = build(s.member_id, wants.get(s.member_id)!);
        if (!payload) return;
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(payload),
            { vapidDetails: keys, TTL: 3600, urgency: "normal", timeout: 5000 },
          );
        } catch (error) {
          // Gone or expired: forget the subscription.
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
        }
      }),
  );
}

/** Pushes notifications created in the last few minutes that haven't been pushed yet. */
export async function deliver(recipients: string[]) {
  if (!vapid() || !recipients.length) return;
  const admin = serviceClient();
  const { data } = await admin
    .from("notifications")
    .update({ pushed_at: new Date().toISOString() })
    .in("recipient", recipients)
    .is("pushed_at", null)
    .gt("created_at", new Date(Date.now() - 5 * 60_000).toISOString())
    .select("recipient, category, kind, actor, link");
  if (!data?.length) return;
  const actors = [...new Set(data.map((n) => n.actor).filter((a): a is string => !!a))];
  const { data: names } = actors.length
    ? await admin.from("profiles").select("member_id, full_name").in("member_id", actors)
    : { data: [] };
  const name = new Map((names ?? []).map((n) => [n.member_id, n.full_name]));
  const latest = new Map(data.map((n) => [n.recipient, n]));
  await send([...latest.keys()], (member, preview) => {
    const n = latest.get(member)!;
    const who = n.actor ? name.get(n.actor) : undefined;
    const body = preview === "full" && who && detailed[n.kind] ? `${who} ${detailed[n.kind]}` : general[n.category];
    return { title: "Circles", body, url: n.link };
  });
}

/** A new direct message: "New message", or "From Alice" with full previews. Never the text. */
export async function deliverMessage(recipient: string, senderName: string, conversation: string) {
  await send([recipient], (_, preview) => ({
    title: "Circles",
    body: preview === "full" ? `New message from ${senderName}` : "New message",
    url: "/app/messages/" + conversation,
  }));
}
