import "server-only";
import { sendNotification } from "web-push";
import { db } from "./database";
import { vapid } from "./platform";

/**
 * Web Push. Payloads carry a general line and a link: never message text, never names unless the
 * member chose full previews, and never anything from a private gathering or concierge request.
 * Runs after the action that created the notification, so it never delays the member.
 */
const general: Record<string, string> = {
  connections: "Something new in your network",
  messages: "Something new in your messages",
  mentions: "Someone mentioned you",
  replies: "A reply to you",
  gatherings: "An update about a gathering",
  concierge: "Your concierge has replied",
  announcements: "News from Circles",
  membership: "News about your membership",
};
const detailed: Record<string, string> = {
  "connection.request": "wants to connect",
  "connection.accepted": "accepted your connection",
  "post.mention": "mentioned you",
  "comment.mention": "mentioned you",
  "post.comment": "replied to your post",
  "comment.reply": "replied to you",
  "message.request": "sent you a message request",
  "gathering.invited": "invited you to a gathering",
  "gathering.request": "asked to join your gathering",
  "gathering.accepted": "confirmed your place",
  "gathering.joined": "is coming to your gathering",
};
type Target = { subscription: string; endpoint: string; p256dh: string; auth: string; preview: string };

async function send(targets: { to: Target; body: string; url: string }[]) {
  const keys = vapid();
  if (!keys) return;
  await Promise.all(
    targets.map(async ({ to, body, url }) => {
      try {
        await sendNotification(
          { endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } },
          JSON.stringify({ title: "Circles", body, url }),
          { vapidDetails: keys, TTL: 3600, urgency: "normal", timeout: 5000 },
        );
      } catch (error) {
        // Gone or expired: forget the subscription.
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db()`select admin.push_gone(${to.subscription})`;
      }
    }),
  );
}

/** Pushes the newest notification each of these members (or anyone) got in the last few minutes. */
export async function deliver(recipients: string[] | null) {
  if (!vapid() || recipients?.length === 0) return;
  const rows = await db()<(Target & { category: string; kind: string; actor: string | null; link: string })[]>`
    select * from admin.push_due(${recipients}::uuid[])`;
  await send(
    rows.map((n) => ({
      to: n,
      url: n.link,
      body: n.preview === "full" && n.actor && detailed[n.kind] ? `${n.actor} ${detailed[n.kind]}` : general[n.category],
    })),
  );
}

/** A new direct message: "New message", or "New message from Alice" with full previews. Never the text. */
export async function deliverMessage(recipient: string, senderName: string, conversation: string) {
  if (!vapid()) return;
  const rows = await db()<Target[]>`select * from admin.push_message(${recipient})`;
  await send(
    rows.map((to) => ({
      to,
      url: "/app/messages/" + conversation,
      body: to.preview === "full" ? `New message from ${senderName}` : "New message",
    })),
  );
}
