"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { deleteMessage, editMessage, markRead, sendMessage } from "@/lib/actions/member";
import { useLive } from "./live";
import { Icon } from "./icons";

export type Message = {
  id: string;
  sender: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  client_id: string;
  status?: "sending" | "failed";
};

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });

/**
 * One conversation, live. New messages arrive through Realtime (row-level security decides what
 * this member may receive). Sending is optimistic and idempotent: a failed message keeps its
 * client id, so Retry can never post it twice. Not end-to-end encrypted.
 */
export function Thread({
  conversation,
  me,
  otherName,
  initial,
  hasMore,
  otherReadAt,
  canWrite,
  note,
}: {
  conversation: string;
  me: string;
  otherName: string;
  initial: Message[];
  hasMore: boolean;
  otherReadAt: string | null;
  canWrite: boolean;
  note?: string;
}) {
  const live = useLive();
  const [messages, setMessages] = useState<Message[]>(initial);
  const [more, setMore] = useState(hasMore);
  const [readAt, setReadAt] = useState(otherReadAt);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const merge = useCallback((incoming: Message) => {
    setMessages((list) => {
      const i = list.findIndex((m) => m.id === incoming.id || (m.client_id === incoming.client_id && m.sender === incoming.sender));
      if (i === -1) return [...list, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const copy = list.slice();
      copy[i] = { ...incoming, status: undefined };
      return copy;
    });
  }, []);

  useEffect(() => {
    if (!live) return;
    void markRead(conversation);
    live.clear("messages");
    const channel = live.client
      .channel("conversation:" + conversation)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation}` }, (payload) => {
        const m = payload.new as Message;
        if (!m?.id) return;
        merge(m);
        if (m.sender !== me && document.visibilityState === "visible") void markRead(conversation);
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${conversation}` },
        (payload) => {
          const row = payload.new as { member_id: string; last_read_at: string };
          if (row.member_id !== me) setReadAt(row.last_read_at);
        },
      )
      .subscribe();
    const visible = () => document.visibilityState === "visible" && void markRead(conversation);
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      live.client.removeChannel(channel);
    };
  }, [live, conversation, me, merge]);

  useLayoutEffect(() => {
    if (stick.current) end.current?.scrollIntoView({ block: "end" });
  }, [messages]);
  useEffect(() => {
    const onScroll = () => {
      stick.current = innerHeight + scrollY >= document.body.scrollHeight - 120;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  async function send(body: string, client = crypto.randomUUID()) {
    const optimistic: Message = {
      id: "local-" + client,
      sender: me,
      body,
      created_at: new Date().toISOString(),
      edited_at: null,
      deleted_at: null,
      client_id: client,
      status: "sending",
    };
    stick.current = true;
    setMessages((list) => [...list.filter((m) => m.client_id !== client), optimistic]);
    const result = await sendMessage(conversation, body, client).catch(() => ({ error: "You're offline." }) as const);
    if ("message" in result && result.message) merge(result.message as unknown as Message);
    else {
      setError(result.error ?? "Not sent.");
      setMessages((list) => list.map((m) => (m.client_id === client ? { ...m, status: "failed" } : m)));
    }
  }

  async function earlier() {
    if (!live || !messages.length) return;
    const oldest = messages.find((m) => !m.status)?.created_at;
    const { data } = await live.client
      .from("messages")
      .select("id, sender, body, created_at, edited_at, deleted_at, client_id")
      .eq("conversation_id", conversation)
      .lt("created_at", oldest ?? new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(30);
    stick.current = false;
    setMore((data?.length ?? 0) === 30);
    setMessages((list) => [...(data ?? []).reverse(), ...list]);
  }

  const lastMine = [...messages].reverse().find((m) => m.sender === me && !m.status && !m.deleted_at);
  let lastDay = "";
  return (
    <div className="thread-page">
      <div className="thread" aria-live="polite" aria-relevant="additions">
        {more && (
          <button className="btn small" style={{ alignSelf: "center" }} onClick={earlier}>
            Earlier messages
          </button>
        )}
        {!messages.length && <p className="empty">{note ?? `Say hello to ${otherName}.`}</p>}
        {messages.map((m) => {
          const day = dayName.format(new Date(m.created_at));
          const showDay = day !== lastDay;
          lastDay = day;
          const mine = m.sender === me;
          return (
            <div key={m.client_id + m.sender} style={{ display: "contents" }}>
              {showDay && <p className="day">{day}</p>}
              {editing === m.id ? (
                <EditBox
                  initial={m.body}
                  onDone={async (body) => {
                    setEditing(null);
                    if (body === null || body === m.body) return;
                    const result = await editMessage(m.id, body);
                    if (result?.error) setError(result.error);
                    else merge({ ...m, body, edited_at: new Date().toISOString() });
                  }}
                />
              ) : (
                <div
                  className={"msg" + (mine ? " mine" : "") + (m.deleted_at ? " removed" : "") + (m.status === "failed" ? " failed" : "")}
                  aria-label={(mine ? "You" : otherName) + ", " + time.format(new Date(m.created_at))}
                >
                  {m.deleted_at ? "Message deleted" : m.body}
                  {m.edited_at && !m.deleted_at && <span className="edited">Edited</span>}
                </div>
              )}
              {m.status === "failed" ? (
                <p className="msg-meta mine">
                  Not sent.{" "}
                  <button className="btn plain small" onClick={() => send(m.body, m.client_id)}>
                    Retry
                  </button>
                </p>
              ) : m.status === "sending" ? (
                <p className="msg-meta mine">Sending…</p>
              ) : mine && !m.deleted_at && editing !== m.id ? (
                <p className="msg-meta mine">
                  {time.format(new Date(m.created_at))}
                  {m.id === lastMine?.id && readAt && readAt >= m.created_at ? " · Read" : ""}
                  {" · "}
                  <button className="btn plain small" style={{ minHeight: 24, padding: 0 }} onClick={() => setEditing(m.id)}>
                    Edit
                  </button>
                  {" · "}
                  <button
                    className="btn plain small"
                    style={{ minHeight: 24, padding: 0 }}
                    onClick={async () => {
                      if (!window.confirm("Delete this message for everyone?")) return;
                      const result = await deleteMessage(m.id);
                      if (result?.error) setError(result.error);
                      else merge({ ...m, body: "", deleted_at: new Date().toISOString() });
                    }}
                  >
                    Delete
                  </button>
                </p>
              ) : null}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {error && (
        <p className="notice error" role="alert" onClick={() => setError("")}>
          {error}
        </p>
      )}
      {canWrite ? (
        <form
          method="post"
          className="compose"
          onSubmit={(e) => {
            e.preventDefault();
            const body = text.trim();
            if (!body) return;
            setText("");
            setError("");
            void send(body);
          }}
        >
          <label htmlFor="message" className="sr-only">
            Message {otherName}
          </label>
          <textarea
            id="message"
            value={text}
            maxLength={4000}
            rows={1}
            placeholder="Message"
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button className="send" aria-label="Send" disabled={!text.trim()}>
            <Icon name="send" />
          </button>
        </form>
      ) : (
        note && <p className="footnote" style={{ textAlign: "center", padding: "12px 0" }}>{note}</p>
      )}
    </div>
  );
}

function EditBox({ initial, onDone }: { initial: string; onDone: (body: string | null) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      method="post"
      className="compose"
      style={{ position: "static", background: "none", alignSelf: "stretch" }}
      onSubmit={(e) => {
        e.preventDefault();
        onDone(value.trim() || null);
      }}
    >
      <label htmlFor="edit" className="sr-only">Edit message</label>
      <textarea id="edit" value={value} onChange={(e) => setValue(e.target.value)} maxLength={4000} autoFocus />
      <button className="send" aria-label="Save edit"><Icon name="check" /></button>
      <button type="button" className="round" aria-label="Cancel edit" onClick={() => onDone(null)}><Icon name="close" /></button>
    </form>
  );
}
