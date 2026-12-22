"use client";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  editComment,
  editPost,
  invite,
  react,
  report,
  savePost,
  savePush,
  setAvatar,
  stopPush,
} from "@/lib/actions/member";
import { reactions, reportReasons } from "@/lib/platform";
import { photoTypes, usePhotos, useUpload } from "./upload";
import { Added } from "./photos";
import { Icon } from "./icons";
import { ActionForm } from "./form";
import { Avatar } from "./avatar";

export function AvatarEditor({ name, src, hasPhoto }: { name: string; src?: string; hasPhoto: boolean }) {
  const upload = useUpload("avatars");
  const [preview, setPreview] = useState(src);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 10 }}>
      <Avatar name={name} src={preview} size={96} />
      <div className="btn-row">
        <button type="button" className="btn small" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : hasPhoto || preview ? "Change photo" : "Add a photo"}
        </button>
        {(hasPhoto || preview) && (
          <button
            type="button"
            className="btn small plain"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const result = await setAvatar(null).catch(() => ({ error: "That didn't work. Try again." }));
              if (result?.error) setError(result.error);
              else setPreview(undefined);
              setBusy(false);
            }}
          >
            Remove
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={photoTypes}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          setError("");
          try {
            const { path, preview } = await upload(file);
            const result = await setAvatar(path);
            if (result?.error) throw new Error(result.error);
            setPreview(preview);
          } catch (err) {
            setError((err as Error).message);
          }
          setBusy(false);
        }}
      />
      <p className="footnote" role="status">
        {error || "Photos are re-saved without their location and other details, and only members can see them."}
      </p>
    </div>
  );
}

/**
 * Writing a post. On a phone it opens full screen as soon as it is touched; on a computer it grows
 * where it is, and takes photos dropped on it or pasted into it. What is written is kept in this
 * tab until it is shared, and a post can only be sent once.
 */
export function Composer({ me, name, avatar, gathering, open: start }: { me: string; name: string; avatar?: string; gathering?: string; open?: boolean }) {
  const [state, run] = useActionState(createPost, undefined);
  const [busy, begin] = useTransition();
  const photos = usePhotos("media", 6);
  const form = useRef<HTMLFormElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [filled, setFilled] = useState(false);
  const [drop, setDrop] = useState(false);
  const key = "circles.draft.post." + me + (gathering ? "." + gathering : "");
  const { clear } = photos;
  const done = useRef(clear);
  done.current = clear;
  useEffect(() => {
    const draft = sessionStorage.getItem(key);
    if (draft && text.current && !text.current.value) {
      text.current.value = draft;
      setFilled(true);
    }
    if (start) text.current?.focus();
  }, [key, start]);
  useEffect(() => {
    if (!state?.ok) return;
    form.current?.reset();
    done.current();
    sessionStorage.removeItem(key);
    setFilled(false);
    setOpen(false);
    text.current?.blur();
  }, [state, key]);
  /* The full-screen sheet is a phone's; Back closes it like any sheet. */
  const sheet = () => matchMedia("(max-width: 959px) and (pointer: coarse)").matches;
  useEffect(() => {
    if (!open) return;
    document.documentElement.style.overflow = "hidden";
    /* iOS lays the keyboard over the page: keep the actions just above it. */
    const vv = window.visualViewport;
    const fit = () => form.current?.style.setProperty("--kb", vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) + "px" : "0px");
    fit();
    vv?.addEventListener("resize", fit);
    return () => {
      document.documentElement.style.overflow = "";
      vv?.removeEventListener("resize", fit);
    };
  }, [open]);
  const problem = photos.error || state?.error;
  return (
    <form
      method="post"
      ref={form}
      className={["composer", open && "open", (filled || photos.photos.length > 0) && "filled", drop && "drop"].filter(Boolean).join(" ")}
      aria-label="New post"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || photos.busy) return; // already on its way
        const data = new FormData(e.currentTarget);
        for (const photo of photos.photos) data.append("media", photo.path);
        begin(() => run(data));
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={() => setDrop(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDrop(false);
        void photos.add([...e.dataTransfer.files]);
      }}
    >
      <div className="sheet-head">
        <button type="button" className="btn plain" onClick={() => { setOpen(false); text.current?.blur(); }}>Cancel</button>
        <b>New post</b>
        <span style={{ width: 64 }} />
      </div>
      <header>
        <Avatar name={name} src={avatar} size={36} />
        <label className="field grow">
          <span className="sr-only">Share something with members</span>
          <textarea
            ref={text}
            name="body"
            placeholder="Share something with members…"
            maxLength={2000}
            required
            rows={2}
            onFocus={() => { if (sheet()) setOpen(true); }}
            onInput={(e) => {
              const value = e.currentTarget.value;
              setFilled(value.trim().length > 0);
              if (value) sessionStorage.setItem(key, value);
              else sessionStorage.removeItem(key);
            }}
            onPaste={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
              if (files.length) { e.preventDefault(); void photos.add(files); }
            }}
          />
        </label>
      </header>
      {gathering && <input type="hidden" name="gathering_id" value={gathering} />}
      <Added photos={photos.photos} onRemove={photos.remove} onMove={photos.move} />
      <footer>
        <div className="btn-row">
          <button type="button" className="btn small" onClick={photos.choose} disabled={photos.busy || photos.full}>
            <Icon name="photo" />
            <span>{photos.busy ? "Preparing…" : "Photos"}</span>
          </button>
          <label className="field compact">
            <span className="sr-only">Who can see this</span>
            <select name="audience" defaultValue="members">
              <option value="members">All members</option>
              <option value="connections">Connections</option>
            </select>
          </label>
        </div>
        <button className="btn primary small" disabled={busy || photos.busy}>
          {busy ? "Sharing…" : "Share"}
        </button>
      </footer>
      <input {...photos.field} />
      <div role="status" aria-live="polite">
        {problem && <p className="notice error" style={{ marginTop: 10 }}>{problem}</p>}
      </div>
    </form>
  );
}

/*
 * What the member chose in this tab, so a page shown again from the router's memory shows it too.
 * In memory only: a reload or signing out forgets it.
 */
const savedHere = new Map<string, boolean>();
const reactedHere = new Map<string, string | null>();

/** Keeps a post for later. Nobody else can see what a member saved. */
export function SaveButton({ post, saved }: { post: string; saved: boolean }) {
  const [kept, setKeptState] = useState(() => savedHere.get(post) ?? saved);
  const setKept = (value: boolean) => { savedHere.set(post, value); setKeptState(value); };
  const [, start] = useTransition();
  return (
    <button
      type="button"
      className={kept ? "act on" : "act"}
      aria-pressed={kept}
      aria-label="Save"
      onClick={() => {
        setKept(!kept);
        start(async () => {
          const result = await savePost(post, !kept).catch(() => ({ error: "offline" }));
          if (result?.error) setKept(kept);
        });
      }}
    >
      <Icon name="bookmark" solid={kept} />
    </button>
  );
}

/**
 * Reactions: one quiet button that opens the five choices. Only the author sees who reacted; the
 * choices say so once, where they are made.
 */
export function Reactions({ post, mine }: { post: string; mine: string | null }) {
  const [current, setCurrentState] = useState(() => (reactedHere.has(post) ? reactedHere.get(post)! : mine));
  const setCurrent = (value: string | null) => { reactedHere.set(post, value); setCurrentState(value); };
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  const choose = (emoji: string) => {
    const next = current === emoji ? null : emoji;
    setCurrent(next);
    setOpen(false);
    start(async () => {
      const result = await react(post, next).catch(() => ({ error: "offline" }));
      if (result?.error) setCurrent(current);
    });
  };
  return (
    <div className="react" ref={box}>
      <button type="button" className={current ? "act on" : "act"} aria-expanded={open} aria-label={current ? `Your reaction: ${current}. Change` : "React"} onClick={() => setOpen(!open)}>
        {current ? <span className="emoji">{current}</span> : <Icon name="smile" />}
      </button>
      {open && (
        <div className="picker" role="group" aria-label="React. Only the author sees it.">
          {reactions.map((emoji) => (
            <button key={emoji} type="button" aria-pressed={current === emoji} onClick={() => choose(emoji)}>{emoji}</button>
          ))}
          <small>Only the author sees it</small>
        </div>
      )}
    </div>
  );
}

/** A members-only link to a post: the share sheet where there is one, otherwise copied. */
export function ShareButton({ post }: { post: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="act"
      aria-label={done ? "Link copied" : "Share link"}
      onClick={async () => {
        const url = location.origin + "/app/posts/" + post;
        try {
          if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ url, title: "A post on Circles" });
          else {
            await navigator.clipboard.writeText(url);
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          }
        } catch {}
      }}
    >
      <Icon name={done ? "check" : "share"} />
    </button>
  );
}

export function PostMenu({ id, body, own, author }: { id: string; body: string; own: boolean; author: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(body);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <details className="menu">
        <summary className="btn plain small" aria-label="More">
          <Icon name="more" />
        </summary>
        <div className="sheet">
          {own ? (
            <>
              <button type="button" data-close onClick={() => setEditing(true)}>Edit</button>
              <button
                type="button"
                data-close
                className="destructive"
                onClick={() => {
                  if (window.confirm("Delete this post?"))
                    start(async () => {
                      const result = await deletePost(id);
                      if (result?.error) setError(result.error);
                    });
                }}
              >
                Delete
              </button>
            </>
          ) : (
            <button type="button" data-close onClick={() => dialog.current?.showModal()}>Report</button>
          )}
        </div>
      </details>
      {editing && (
        <div className="stack editing">
          <label className="field">
            <span>Edit post</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
          </label>
          <div className="btn-row">
            <button
              className="btn primary small"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const result = await editPost(id, text);
                  if (result?.error) setError(result.error);
                  else setEditing(false);
                })
              }
            >
              Save
            </button>
            <button className="btn small" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p className="notice error" role="alert" style={{ flexBasis: "100%" }}>{error}</p>}
      {!own && <ReportDialog ref={dialog} kind="post" target={id} subject={author} />}
    </>
  );
}

export function ReportDialog({
  ref,
  kind,
  target,
  subject,
}: {
  ref: React.Ref<HTMLDialogElement>;
  kind: "member" | "post" | "comment" | "message" | "gathering";
  target: string;
  subject: string;
}) {
  return (
    <dialog ref={ref} className="sheet-dialog" aria-label="Report">
      <div className="inner">
        <div className="bar">
          <h2 className="title3">Report</h2>
          <form method="dialog">
            <button className="round" aria-label="Close">
              <Icon name="close" />
            </button>
          </form>
        </div>
        <p className="footnote" style={{ marginTop: 0 }}>
          Circles reviews every report. {kind === "message" ? "The text of this message is shared with the team, and nothing else from your conversation." : ""}
        </p>
        <ActionForm action={report} submit="Send report" pending="Sending…">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="target" value={target} />
          <input type="hidden" name="subject" value={subject} />
          <label className="field">
            <span>Reason</span>
            <select name="reason" required defaultValue="">
              <option value="" disabled>Choose a reason</option>
              {Object.entries(reportReasons).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Anything to add</span>
            <textarea name="note" maxLength={1000} placeholder="Optional" />
          </label>
          <label className="check">
            <input type="checkbox" name="block" />
            <span>Also block this member</span>
          </label>
        </ActionForm>
      </div>
    </dialog>
  );
}

export function ReportButton(props: { kind: "member" | "post" | "comment" | "message" | "gathering"; target: string; subject: string; label?: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={props.className} onClick={() => dialog.current?.showModal()}>{props.label ?? "Report"}</button>
      <ReportDialog ref={dialog} kind={props.kind} target={props.target} subject={props.subject} />
    </>
  );
}

export function CommentForm({ post, parent, to, onDone }: { post: string; parent?: string; to?: string; onDone?: () => void }) {
  const [state, run] = useActionState(addComment, undefined);
  const [busy, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const label = to ? "Reply to " + to : "Reply";
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!state?.ok) return;
    form.current?.reset();
    done.current?.();
  }, [state]);
  return (
    <form
      method="post"
      ref={form}
      className="compose inline"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(() => run(data));
      }}
    >
      <input type="hidden" name="post_id" value={post} />
      {parent && <input type="hidden" name="parent_id" value={parent} />}
      <label className="sr-only" htmlFor={id}>{label}</label>
      <textarea id={id} name="body" placeholder={label + "…"} maxLength={1000} rows={1} required autoFocus={!!parent} />
      <button className="send" aria-label="Send reply" disabled={busy}>
        <Icon name="send" />
      </button>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}

/** What can be done with a reply: answer it, change or delete your own, or report it. */
export function CommentTools({
  id,
  post,
  thread,
  body,
  author,
  name,
  own,
  mayDelete,
}: {
  id: string;
  post: string;
  /** The reply that starts this thread. */
  thread: string;
  body: string;
  author: string;
  name: string;
  own: boolean;
  mayDelete: boolean;
}) {
  const [open, setOpen] = useState<"reply" | "edit" | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const report = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="tools">
        <button type="button" onClick={() => setOpen(open === "reply" ? null : "reply")}>Reply</button>
        {own && <button type="button" onClick={() => setOpen(open === "edit" ? null : "edit")}>Edit</button>}
        {mayDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              window.confirm("Delete this reply?") &&
              start(async () => {
                const result = await deleteComment(id);
                if (result?.error) setError(result.error);
              })
            }
          >
            Delete
          </button>
        )}
        {!own && <button type="button" onClick={() => report.current?.showModal()}>Report</button>}
      </div>
      {open === "reply" && <CommentForm post={post} parent={thread} to={name} onDone={() => setOpen(null)} />}
      {open === "edit" && (
        <form
          method="post"
          className="compose inline"
          onSubmit={(e) => {
            e.preventDefault();
            const text = String(new FormData(e.currentTarget).get("body"));
            start(async () => {
              const result = await editComment(id, text);
              if (result?.error) setError(result.error);
              else setOpen(null);
            });
          }}
        >
          <textarea name="body" aria-label="Edit reply" defaultValue={body} maxLength={1000} rows={2} required autoFocus />
          <button className="send" aria-label="Save reply" disabled={busy}><Icon name="check" /></button>
        </form>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {!own && <ReportDialog ref={report} kind="comment" target={id} subject={author} />}
    </>
  );
}

export function InvitePicker({
  gathering,
  candidates,
}: {
  gathering: string;
  candidates: { id: string; name: string; handle: string; avatar?: string }[];
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, start] = useTransition();
  if (!candidates.length)
    return (
      <p role="status" className="footnote">
        {message ? message + " " : ""}Everyone you're connected with has been invited.
      </p>
    );
  return (
    <div className="stack">
      <ul className="list" style={{ "--inset": "72px" } as React.CSSProperties}>
        {candidates.map((c) => (
          <li key={c.id}>
            <label className="row" style={{ cursor: "pointer" }}>
              <Avatar name={c.name} src={c.avatar} size={40} />
              <span className="grow">
                <span className="name" style={{ display: "block" }}>{c.name}</span>
                <span className="sub" style={{ display: "block" }}>@{c.handle}</span>
              </span>
              <input
                type="checkbox"
                style={{ width: 22, height: 22, accentColor: "var(--bubble)" }}
                checked={chosen.includes(c.id)}
                onChange={(e) => setChosen((list) => (e.target.checked ? [...list, c.id] : list.filter((x) => x !== c.id)))}
              />
            </label>
          </li>
        ))}
      </ul>
      <button
        className="btn primary block"
        disabled={!chosen.length || busy}
        onClick={() =>
          start(async () => {
            const result = await invite(gathering, chosen);
            setMessage(result.error ?? `Invited ${result.invited}.`);
            if (!result.error) setChosen([]);
          })
        }
      >
        {busy ? "Inviting…" : chosen.length ? `Invite ${chosen.length}` : "Choose who to invite"}
      </button>
      <p role="status" className="footnote">{message}</p>
    </div>
  );
}

function base64ToBytes(value: string) {
  const padded = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

/** Web Push on this device. On iPhone it works once Circles is added to the Home Screen (iOS 16.4+). */
export function PushToggle({ publicKey, enabled }: { publicKey: string | null; enabled: boolean }) {
  const [state, setState] = useState<"unknown" | "unsupported" | "standalone" | "denied" | "on" | "off">("unknown");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const standalone = matchMedia("(display-mode: standalone)").matches;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState(ios && !standalone ? "standalone" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/app/");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub && enabled ? "on" : "off");
    })();
  }, [enabled]);
  if (!publicKey) return <p className="footnote">Push notifications aren't set up on this server yet.</p>;
  const text = {
    unknown: "Checking this device…",
    unsupported: "This browser doesn't support push notifications.",
    standalone: "On iPhone, add Circles to your Home Screen first (Share › Add to Home Screen), then open it from there.",
    denied: "Notifications are blocked for Circles in this browser's settings.",
    on: "On for this device. Notifications say only what kind of update it is, unless you choose full previews.",
    off: "Off for this device.",
  }[state];
  return (
    <div className="stack">
      <p className="footnote" role="status">{text}</p>
      {(state === "on" || state === "off") && (
        <button
          className={"btn " + (state === "on" ? "" : "primary")}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/app/" });
              await navigator.serviceWorker.ready;
              if (state === "on") {
                const sub = await reg.pushManager.getSubscription();
                await sub?.unsubscribe();
                await stopPush(sub?.endpoint ?? null);
                setState("off");
              } else {
                const permission = await Notification.requestPermission();
                if (permission !== "granted") {
                  setState(permission === "denied" ? "denied" : "off");
                  return;
                }
                const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(publicKey) });
                const result = await savePush(sub.toJSON());
                if (result?.error) throw new Error(result.error);
                setState("on");
              }
              router.refresh();
            } catch {
              setState("off");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "One moment…" : state === "on" ? "Turn off on this device" : "Turn on for this device"}
        </button>
      )}
    </div>
  );
}
