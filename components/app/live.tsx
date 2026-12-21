"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Database } from "@/lib/database.types";
import { Icon } from "./icons";

type Live = {
  client: SupabaseClient<Database>;
  me: string;
  notifications: boolean;
  messages: boolean;
  clear: (kind: "notifications" | "messages") => void;
  online: boolean;
};
const Context = createContext<Live | null>(null);
export const useLive = () => useContext(Context);

let cached: { token: string; expiresAt: number } | null = null;
/** The current access token, from the server (the refresh token never reaches the browser). */
export async function accessToken() {
  if (cached && cached.expiresAt * 1000 - Date.now() > 60_000) return cached.token;
  const response = await fetch("/api/session", { cache: "no-store", credentials: "same-origin" }).catch(() => null);
  if (!response?.ok) return null;
  cached = await response.json();
  return cached!.token;
}

export function LiveProvider({
  url,
  publishableKey,
  me,
  unread,
  children,
}: {
  url: string;
  publishableKey: string;
  me: string;
  unread: { notifications: boolean; messages: boolean };
  children: React.ReactNode;
}) {
  const client = useMemo(
    () => createClient<Database>(url, publishableKey, { accessToken }),
    [url, publishableKey],
  );
  const [notifications, setNotifications] = useState(unread.notifications);
  const [messages, setMessages] = useState(unread.messages);
  const [online, setOnline] = useState(true);

  useEffect(() => setNotifications(unread.notifications), [unread.notifications]);
  useEffect(() => setMessages(unread.messages), [unread.messages]);

  useEffect(() => {
    let channel: ReturnType<typeof client.channel> | undefined;
    let alive = true;
    (async () => {
      const token = await accessToken();
      if (!token || !alive) return;
      await client.realtime.setAuth(token);
      channel = client
        .channel("member:" + me)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient=eq.${me}` }, () =>
          setNotifications(true),
        )
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
          if ((payload.new as { sender: string }).sender !== me) setMessages(true);
        })
        .subscribe();
    })();
    // Access tokens last an hour: hand Realtime a fresh one before that.
    const timer = setInterval(async () => {
      const token = await accessToken();
      if (token) await client.realtime.setAuth(token);
    }, 20 * 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
      if (channel) client.removeChannel(channel);
    };
  }, [client, me]);

  useEffect(() => {
    // The worker caches nothing; it gives an offline screen and shows push notifications.
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    addEventListener("online", update);
    addEventListener("offline", update);
    return () => {
      removeEventListener("online", update);
      removeEventListener("offline", update);
    };
  }, []);

  const value = useMemo<Live>(
    () => ({
      client,
      me,
      notifications,
      messages,
      online,
      clear: (kind) => (kind === "notifications" ? setNotifications(false) : setMessages(false)),
    }),
    [client, me, notifications, messages, online],
  );
  return (
    <Context.Provider value={value}>
      {!online && (
        <div className="offline" role="status">
          You're offline. Changes will need a connection.
        </div>
      )}
      {children}
    </Context.Provider>
  );
}

/** Clears a dot once its page has been seen. */
export function Seen({ kind }: { kind: "notifications" | "messages" }) {
  const live = useLive();
  useEffect(() => live?.clear(kind), [live, kind]);
  return null;
}

export function Bell() {
  const live = useLive();
  return (
    <a className="round" href="/app/notifications" aria-label={live?.notifications ? "Notifications, new" : "Notifications"}>
      <Icon name="bell" />
      {live?.notifications && <span className="dot" />}
    </a>
  );
}

export function MessagesButton() {
  const live = useLive();
  return (
    <a className="round" href="/app/messages" aria-label={live?.messages ? "Messages, unread" : "Messages"}>
      <Icon name="messages" />
      {live?.messages && <span className="dot" />}
    </a>
  );
}
