"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  editPost,
  invite,
  react,
  report,
  savePush,
  setAvatar,
  stopPush,
} from "@/lib/actions/member";
import { reactions, reportReasons } from "@/lib/platform";
import { useLive } from "./live";
import { Icon } from "./icons";
import { ActionForm } from "./form";
import { Avatar } from "./avatar";

/** Re-encodes a photo as JPEG of at most 1,600 px. Drawing it to a canvas drops EXIF, location included. */
async function reencode(file: File, max = 1600) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && file.type !== "") throw new Error("Choose a photo.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too large.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("That photo couldn't be read."))), "image/jpeg", 0.86),
  );
}

function useUpload(bucket: "avatars" | "media") {
  const live = useLive();
  return async (file: File) => {
    if (!live) throw new Error("Not connected.");
    const blob = await reencode(file);
    const path = `${live.me}/${crypto.randomUUID()}.jpg`;
    const { error } = await live.client.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error("The photo couldn't be uploaded. Try again.");
    return { path, preview: URL.createObjectURL(blob) };
  };
}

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
              await setAvatar(null);
              setPreview(undefined);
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
        accept="image/jpeg,image/png,image/webp,image/heic"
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

export function Composer({ name, avatar, gathering }: { name: string; avatar?: string; gathering?: string }) {
  const upload = useUpload("media");
  const [state, run] = useActionState(createPost, undefined);
  const [busy, start] = useTransition();
  const [photo, setPhoto] = useState<{ path: string; preview: string }>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state?.ok) {
      form.current?.reset();
      setPhoto(undefined);
    }
  }, [state]);
  return (
    <form
      method="post"
      ref={form}
      className="post composer"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (photo) data.set("media", photo.path);
        start(() => run(data));
      }}
    >
      <header>
        <Avatar name={name} src={avatar} size={36} />
        <div className="grow">
          <label className="field" style={{ gap: 0 }}>
            <span className="sr-only">Share something with members</span>
            <textarea name="body" placeholder="Share something with members…" maxLength={2000} required rows={3} />
          </label>
        </div>
      </header>
      {gathering && <input type="hidden" name="gathering_id" value={gathering} />}
      {photo && (
        <div className="media">
          <img src={photo.preview} alt="Photo to share" />
        </div>
      )}
      <footer style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div className="btn-row">
          <button type="button" className="btn small" onClick={() => picker.current?.click()} disabled={uploading}>
            <Icon name="photo" />
            {uploading ? "Preparing…" : photo ? "Change photo" : "Photo"}
          </button>
          <label className="field" style={{ gap: 0 }}>
            <span className="sr-only">Who can see this</span>
            <select name="audience" defaultValue="members" style={{ minHeight: 34, padding: "4px 36px 4px 12px", backgroundPosition: "calc(100% - 18px) 15px, calc(100% - 13px) 15px" }}>
              <option value="members">All members</option>
              <option value="connections">Connections</option>
            </select>
          </label>
        </div>
        <button className="btn primary small" disabled={busy || uploading}>
          {busy ? "Sharing…" : "Share"}
        </button>
      </footer>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setUploading(true);
          setError("");
          try {
            setPhoto(await upload(file));
          } catch (err) {
            setError((err as Error).message);
          }
          setUploading(false);
        }}
      />
      <div role="status" aria-live="polite">
        {(error || state?.error) && <p className="notice error" style={{ marginTop: 10 }}>{error || state?.error}</p>}
      </div>
    </form>
  );
}

/** Reactions: only the author sees who reacted. Everyone else just sees their own choice. */
export function Reactions({ post, mine }: { post: string; mine: string | null }) {
  const [current, setCurrent] = useState(mine);
  const [, start] = useTransition();
  return (
    <div className="reactions" role="group" aria-label="React">
      {reactions.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-pressed={current === emoji}
          onClick={() => {
            const next = current === emoji ? null : emoji;
            setCurrent(next);
            start(async () => {
              const result = await react(post, next);
              if (result?.error) setCurrent(current);
            });
          }}
        >
          {emoji}
        </button>
      ))}
    </div>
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
              <button type="button" onClick={() => setEditing(true)}>Edit</button>
              <button
                type="button"
                className="destructive"
                onClick={() => {
                  if (window.confirm("Delete this post?")) start(async () => void (await deletePost(id)));
                }}
              >
                Delete
              </button>
            </>
          ) : (
            <button type="button" onClick={() => dialog.current?.showModal()}>Report</button>
          )}
        </div>
      </details>
      {editing && (
        <div className="stack" style={{ marginTop: 10 }}>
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
          {error && <p className="notice error">{error}</p>}
        </div>
      )}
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

export function ReportButton(props: { kind: "member" | "post" | "comment" | "message" | "gathering"; target: string; subject: string; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>{props.label ?? "Report"}</button>
      <ReportDialog ref={dialog} {...props} />
    </>
  );
}

export function CommentForm({ post }: { post: string }) {
  const [state, run] = useActionState(addComment, undefined);
  const [busy, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form
      method="post"
      ref={form}
      className="compose"
      style={{ position: "static", background: "none" }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(() => run(data));
      }}
    >
      <input type="hidden" name="post_id" value={post} />
      <label className="sr-only" htmlFor="reply">Reply</label>
      <textarea id="reply" name="body" placeholder="Reply…" maxLength={1000} rows={1} required />
      <button className="send" aria-label="Send reply" disabled={busy}>
        <Icon name="send" />
      </button>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}

export function DeleteComment({ id }: { id: string }) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className="btn plain small"
      disabled={busy}
      onClick={() => window.confirm("Delete this reply?") && start(async () => void (await deleteComment(id)))}
    >
      Delete
    </button>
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
            setChosen([]);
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
      const reg = await navigator.serviceWorker.getRegistration();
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
              const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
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
