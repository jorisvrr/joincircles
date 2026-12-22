"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionForm } from "./form";
import { join, setNewPassword } from "@/lib/actions/auth";
import { normaliseCode, showCode } from "@/lib/access-code";

/**
 * What came with the link, after the #. That part never reaches a server or its logs, and it is taken
 * out of the address bar once read, so it isn't kept in the browser's history either.
 */
function useFragment() {
  const [values, setValues] = useState<URLSearchParams | null>(null);
  useEffect(() => {
    const read = () => {
      setValues(new URLSearchParams(location.hash.slice(1)));
      if (location.hash) history.replaceState(null, "", location.pathname);
    };
    read();
    /* A link opened while this page is already there changes only that part, without loading anything. */
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return values;
}

export function Password({ label = "Choose a password" }: { label?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="with-button">
        <input name="password" type={shown ? "text" : "password"} autoComplete="new-password" minLength={10} maxLength={128} required aria-describedby="password-hint" />
        <button type="button" className="btn plain small" aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
        </button>
      </span>
      <small className="hint" id="password-hint">At least 10 characters, with a letter and a number.</small>
    </label>
  );
}

export function JoinForm() {
  const link = useFragment();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  useEffect(() => {
    if (!link) return;
    if (link.get("e")) setEmail(link.get("e")!);
    if (link.get("c")) setCode(showCode(normaliseCode(link.get("c")!)));
  }, [link]);
  return (
    <ActionForm action={join} submit="Create my account" pending="One moment…">
      <label className="field">
        <span>Email</span>
        <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="The address we invited" required />
      </label>
      <label className="field">
        <span>Code</span>
        <input name="code" className="code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={16} placeholder="XXXXX XXXXX" required />
      </label>
      <Password />
      <label className="check">
        <input type="checkbox" name="terms" required />
        <span>
          I've read the <a className="link" href="/app/rules" target="_blank">house rules</a> and <a className="link" href="/app/privacy" target="_blank">how Circles uses my information</a>. Members will see my profile as I set it up next.
        </span>
      </label>
    </ActionForm>
  );
}

export function ResetForm() {
  const link = useFragment();
  const [token, setToken] = useState("");
  useEffect(() => {
    if (link?.get("k")) setToken(link.get("k")!);
  }, [link]);
  if (link && !token && !link.get("k"))
    return (
      <p className="notice error" role="status">
        Open this page from the link in your email, or <Link className="link" href="/app/forgot">ask for a new one</Link>.
      </p>
    );
  return (
    <ActionForm action={setNewPassword} submit="Save password">
      <input type="hidden" name="token" value={token} />
      <Password label="New password" />
    </ActionForm>
  );
}
