"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { deleteMessage, editMessage, markRead, sendMessage } from "@/lib/actions/member";
import { ReportButton } from "./interactive";
import { useLive } from "./live";
import { Icon } from "./icons";
import { Added, Photos } from "./photos";
import { usePhotos } from "./upload";

export type Message = {
  id: string;
  sender: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  client_id: string;
  media_path: string | null;
  /** The photo itself: a signed address, or the picture on this device while it is being sent. */
  photo?: string;
  status?: "sending" | "failed";
};

const fields = "id, sender, body, created_at, edited_at, deleted_at, client_id, media_path";
/** The reader's own time. The server doesn't know it, so the first drawing is in Circles' time. */
function useClock() {
  const timeZone = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "Europe/Amsterdam",
  );
  return useMemo(
    () => ({
      time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }),
      dayName: new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone }),
    }),
    [timeZone],
  );
}
/** Reading is noted when it can be: without a connection the next message or visit does it. */
const seen = (conversation: string) => void markRead(conversation).catch(() => undefined);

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
  const { time, dayName } = useClock();
  const [messages, setMessages] = useState<Message[]>(initial);
  const [more, setMore] = useState(hasMore);
  const [readAt, setReadAt] = useState(otherReadAt);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const draft = "circles.draft.message." + conversation;
  const box = useRef<HTMLTextAreaElement>(null);
  /* A draft per conversation, kept in this tab until it is sent. */
  useEffect(() => {
    const kept = sessionStorage.getItem(draft);
    if (kept) setText(kept);
  }, [draft]);
  useEffect(() => {
    if (text) sessionStorage.setItem(draft, text);
    else sessionStorage.removeItem(draft);
    const el = box.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 160) + "px";
    }
  }, [text, draft]);
  const photos = usePhotos("chat", 1);
  const end = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const merge = useCallback((incoming: Message) => {
    setMessages((list) => {
      const i = list.findIndex((m) => m.id === incoming.id || (m.client_id === incoming.client_id && m.sender === incoming.sender));
      if (i === -1) return [...list, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const copy = list.slice();
      copy[i] = { ...incoming, photo: incoming.photo ?? list[i].photo, status: undefined };
      return copy;
    });
  }, []);

  /* A photo's address is Circles' own: the server checks it as this member when it is first shown. */
  const shown = (m: Message) => m.photo ?? (m.media_path && !m.deleted_at ? `/app/photo/chat/${m.media_path}` : undefined);

  /* Everything since the last message here, for after a lost connection or a sleeping phone. */
  const latest = useRef("");
  latest.current = messages.filter((m) => !m.status).at(-1)?.created_at ?? "";
  const catchUp = useCallback(async () => {
    if (!live) return;
    let query = live.client.from("messages").select(fields).eq("conversation_id", conversation).order("created_at").limit(100);
    if (latest.current) query = query.gt("created_at", latest.current);
    const { data } = await query; // Offline this resolves with an error, and the next connection tries again.
    for (const m of data ?? []) merge(m);
  }, [live, conversation, merge]);

  useEffect(() => {
    if (!live) return;
    seen(conversation);
    live.clear("messages");
    const channel = live.client
      .channel("conversation:" + conversation)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation}` }, (payload) => {
        const m = payload.new as Message;
        if (!m?.id) return;
        merge(m);
        if (m.sender !== me && document.visibilityState === "visible") seen(conversation);
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${conversation}` },
        (payload) => {
          const row = payload.new as { member_id: string; last_read_at: string };
          if (row.member_id !== me) setReadAt(row.last_read_at);
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void catchUp();
      });
    const visible = () => {
      if (document.visibilityState !== "visible") return;
      void catchUp();
      seen(conversation);
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      live.client.removeChannel(channel);
    };
  }, [live, conversation, me, merge, catchUp]);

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

  async function send(body: string, photo?: { path: string; preview?: string }, client: string = crypto.randomUUID()) {
    const optimistic: Message = {
      id: "local-" + client,
      sender: me,
      body,
      created_at: new Date().toISOString(),
      edited_at: null,
      deleted_at: null,
      client_id: client,
      media_path: photo?.path ?? null,
      photo: photo?.preview,
      status: "sending",
    };
    stick.current = true;
    setMessages((list) => [...list.filter((m) => m.client_id !== client), optimistic]);
    const result = await sendMessage(conversation, body, client, photo?.path ?? null).catch(() => ({ error: "You're offline." }) as const);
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
      .select(fields)
      .eq("conversation_id", conversation)
      .lt("created_at", oldest ?? new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(30);
    stick.current = false;
    setMore((data?.length ?? 0) === 30);
    setMessages((list) => [...(data ?? []).reverse(), ...list]);
  }

  const lastMine = [...messages].reverse().find((m) => m.sender === me && !m.status && !m.deleted_at);
  /* Messages from one person within a few minutes read as one group: one time under the last. */
  const near = (x?: Message, y?: Message) =>
    !!x && !!y && x.sender === y.sender && Math.abs(Date.parse(y.created_at) - Date.parse(x.created_at)) < 5 * 60_000 &&
    dayName.format(new Date(x.created_at)) === dayName.format(new Date(y.created_at));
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
        {messages.map((m, i) => {
          const day = dayName.format(new Date(m.created_at));
          const showDay = day !== lastDay;
          lastDay = day;
          const mine = m.sender === me;
          const joinsBefore = near(messages[i - 1], m);
          const joinsAfter = near(m, messages[i + 1]);
          const open = picked === m.id;
          const read = m.id === lastMine?.id && readAt && readAt >= m.created_at;
          const shape = (joinsBefore ? " after" : "") + (joinsAfter ? " before" : "");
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
                  className={"msg" + shape + (mine ? " mine" : "") + (open ? " picked" : "") + (m.deleted_at ? " removed" : "") + (m.status ? " " + m.status : "") + (m.media_path && !m.deleted_at ? " with-photo" : "")}
                  aria-label={(mine ? "You" : otherName) + ", " + time.format(new Date(m.created_at))}
                  onClick={(e) => {
                    if (m.status || m.deleted_at || (e.target as Element).closest("button, a")) return;
                    setPicked(open ? null : m.id);
                  }}
                  onContextMenu={(e) => {
                    if (m.status || m.deleted_at) return;
                    e.preventDefault();
                    setPicked(m.id);
                  }}
                >
                  {shown(m) && <Photos sources={[shown(m)!]} by={mine ? "you" : otherName} />}
                  {m.deleted_at ? "Message deleted" : m.media_path ? m.body && <span className="caption">{m.body}</span> : m.body}
                  {m.edited_at && !m.deleted_at && <span className="edited">Edited</span>}
                </div>
              )}
              {m.status === "failed" ? (
                <div className="msg-meta mine failed">
                  Not sent.{" "}
                  <button className="btn plain small" onClick={() => send(m.body, m.media_path ? { path: m.media_path, preview: m.photo } : undefined, m.client_id)}>
                    Retry
                  </button>
                </div>
              ) : m.status === "sending" ? (
                !joinsAfter && <div className="msg-meta mine">Sending…</div>
              ) : open && !m.deleted_at && editing !== m.id ? (
                <div className={"msg-meta tools" + (mine ? " mine" : "")}>
                  <span>{time.format(new Date(m.created_at))}</span>
                  {mine ? (
                    <>
                      {m.body && <button className="btn plain small" onClick={() => { setPicked(null); setEditing(m.id); }}>Edit</button>}
                      <button
                        className="btn plain small destructive"
                        onClick={async () => {
                          if (!window.confirm("Delete this message for everyone?")) return;
                          setPicked(null);
                          const result = await deleteMessage(m.id);
                          if (result?.error) setError(result.error);
                          else merge({ ...m, body: "", deleted_at: new Date().toISOString() });
                        }}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    <ReportButton kind="message" target={m.id} subject={m.sender} className="btn plain small" />
                  )}
                </div>
              ) : !joinsAfter || read ? (
                <div className={"msg-meta" + (mine ? " mine" : "")}>
                  {!joinsAfter && time.format(new Date(m.created_at))}
                  {read ? (joinsAfter ? "" : " · ") + "Read" : ""}
                </div>
              ) : null}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {(error || photos.error) && (
        <p className="notice error" role="alert">
          {error || photos.error}
        </p>
      )}
      {canWrite ? (
        <form
          method="post"
          className="compose"
          onSubmit={(e) => {
            e.preventDefault();
            const body = text.trim();
            const [photo] = photos.photos;
            if (!body && !photo) return;
            setText("");
            setError("");
            photos.clear();
            void send(body, photo);
          }}
        >
          <Added photos={photos.photos} onRemove={photos.remove} />
          <button type="button" className="round" aria-label="Add a photo" disabled={photos.busy || photos.full} aria-busy={photos.busy} onClick={photos.choose}>
            <Icon name="photo" />
          </button>
          <input {...photos.field} />
          <label htmlFor="message" className="sr-only">
            Message {otherName}
          </label>
          <textarea
            id="message"
            ref={box}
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
          <button className="send" aria-label="Send" disabled={photos.busy || (!text.trim() && !photos.photos.length)}>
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
