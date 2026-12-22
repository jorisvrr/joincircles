"use client";
import Link from "next/link";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
let asking: Promise<string | null> | null = null;
/** The current access token, from the server (the refresh token never reaches the browser). */
export async function accessToken() {
  if (cached && cached.expiresAt * 1000 - Date.now() > 60_000) return cached.token;
  /* One request, however many parts of the page need it at the same time. */
  asking ??= fetch("/app/session", { cache: "no-store", credentials: "same-origin" })
    .then(async (response) => {
      if (!response.ok) return null;
      cached = (await response.json()) as { token: string; expiresAt: number };
      return cached.token;
    })
    .catch(() => null)
    .finally(() => (asking = null));
  return asking;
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
  const router = useRouter();
  const away = useRef(0);
  const path = usePathname();
  /* For feedback: which screen someone came from. It stays in this tab until they send some. */
  useEffect(() => {
    if (!/^\/app\/account(\/feedback)?$/.test(path)) sessionStorage.setItem("circles.screen", path);
  }, [path]);

  useEffect(() => setNotifications(unread.notifications), [unread.notifications]);
  useEffect(() => setMessages(unread.messages), [unread.messages]);

  /* Something new arrived: pages kept in memory are out of date, so the one on screen is fetched again,
     once, a moment later. A message in the open conversation is already shown by the conversation
     itself; one in another conversation updates the list beside it. */
  const here = useRef(path);
  useEffect(() => { here.current = path; }, [path]);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stale = useCallback((conversation?: string) => {
    const open = /^\/app\/messages\/([0-9a-f-]{36})/.exec(here.current)?.[1];
    if (open && (!conversation || conversation === open)) return;
    clearTimeout(later.current);
    later.current = setTimeout(() => router.refresh(), 1200);
  }, [router]);

  useEffect(() => {
    let channel: ReturnType<typeof client.channel> | undefined;
    let alive = true;
    (async () => {
      const token = await accessToken();
      if (!token || !alive) return;
      await client.realtime.setAuth(token);
      channel = client
        .channel("member:" + me)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient=eq.${me}` }, () => {
          setNotifications(true);
          stale();
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
          const message = payload.new as { sender: string; conversation_id: string };
          if (message.sender === me) return;
          setMessages(true);
          stale(message.conversation_id);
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
  }, [client, me, stale]);

  useEffect(() => {
    // The worker caches nothing; it gives an offline screen and shows push notifications.
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/app/" }).catch(() => undefined);
    /* A tapped notification opens its page here, in place, instead of reloading the app. */
    const open = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: unknown } | null;
      if (data?.type !== "circles:open" || typeof data.url !== "string" || !/^\/app\/[a-z0-9/_@.-]*$/i.test(data.url) || data.url.includes("..")) return;
      event.ports[0]?.postMessage("ok");
      router.push(data.url);
    };
    navigator.serviceWorker.addEventListener("message", open);
    return () => navigator.serviceWorker.removeEventListener("message", open);
  }, [router]);

  useEffect(() => {
    /* What arrived while the phone was asleep or offline never came through Realtime: ask again. */
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) router.refresh();
    };
    const visible = () => {
      if (document.visibilityState === "hidden") away.current = Date.now();
      else if (away.current && Date.now() - away.current > 60_000) router.refresh();
    };
    setOnline(navigator.onLine);
    addEventListener("online", update);
    addEventListener("offline", update);
    document.addEventListener("visibilitychange", visible);
    return () => {
      removeEventListener("online", update);
      removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [router]);

  useEffect(() => {
    /* Menus close like menus do: on a choice, on a press anywhere else, and on Escape. */
    const menus = () => document.querySelectorAll<HTMLDetailsElement>("details.menu[open]");
    const press = (e: Event) => {
      const at = e.target as Element;
      for (const menu of menus())
        if (!menu.contains(at) || (e.type === "click" && at.closest("[data-close]"))) menu.open = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      for (const menu of menus()) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("click", press);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("click", press);
      document.removeEventListener("keydown", key);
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
    <Link className="round" href="/app/notifications" aria-label={live?.notifications ? "Notifications, new" : "Notifications"}>
      <Icon name="bell" />
      {live?.notifications && <span className="dot" />}
    </Link>
  );
}

export function MessagesButton() {
  const live = useLive();
  return (
    <Link className="round" href="/app/messages" aria-label={live?.messages ? "Messages, unread" : "Messages"}>
      <Icon name="messages" />
      {live?.messages && <span className="dot" />}
    </Link>
  );
}
