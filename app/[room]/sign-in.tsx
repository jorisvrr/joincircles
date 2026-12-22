"use client";
import { useEffect, useRef, useState } from "react";
import { Orbit } from "@/components/brand";
import type { Stage } from "@/lib/server/session";
import { codeOf, send } from "./send";

const errors: Record<Exclude<Stage, "ready">, Record<number, string>> = {
  password: {
    400: "Check your email and password.",
    401: "Those details don’t give access.",
  },
  enroll: { 400: "That code isn’t right. Use the newest one in your app." },
  code: { 400: "That code isn’t right. Use the newest one in your app." },
};
const general: Record<number, string> = {
  401: "Your session ended. Sign in again.",
  429: "Too many attempts. Please wait 15 minutes before trying again.",
};

/** Password, then a one-time code. The first time, the code comes after adding an authenticator app. */
export default function SignIn({ start }: { start: Stage }) {
  const [at, setAt] = useState(start);
  const [setup, setSetup] = useState<{ qr: string; secret: string; uri: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (at !== "password") field.current?.focus();
  }, [at, setup]);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (error) {
      const code = codeOf(error);
      setMessage(
        (at !== "ready" && errors[at][code]) ||
          general[code] ||
          "Review service unavailable. Please try again.",
      );
      if (code === 401 && at !== "password") {
        setSetup(undefined);
        setAt("password");
      }
      if (field.current && at !== "password") field.current.value = "";
      setBusy(false);
      field.current?.focus();
      return;
    }
    setBusy(false);
  }
  const enroll = () =>
    attempt(async () => {
      setSetup(await (await send({ action: "enroll" })).json());
    });
  useEffect(() => {
    if (at === "enroll" && !setup) void enroll();
  }, [at]);

  return (
    <main className="admin signin" aria-busy={busy}>
      <form
        key={at === "password" ? "password" : "code"}
        method="post"
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void attempt(async () => {
            if (at === "password") {
              const res = await send({
                action: "login",
                email: String(f.get("email")).trim(),
                password: String(f.get("password")),
              });
              setAt((await res.json()).stage);
            } else {
              await send({
                action: "verify",
                code: String(f.get("code")).replace(/\s/g, ""),
              });
              /* A fresh page, so the server decides again before it sends the dashboard. */
              location.reload();
              await new Promise(() => {});
            }
          });
        }}
      >
        <Orbit />
        <h1>
          {at === "password"
            ? "Membership review"
            : at === "enroll"
              ? "Set up a second step"
              : "Enter your code"}
        </h1>
        <p className="muted">
          {at === "password"
            ? "Authorised reviewers only."
            : at === "enroll"
              ? "Scan this with an authenticator app, such as Apple Passwords, 1Password or Google Authenticator. Then enter the code it shows."
              : "Six digits from your authenticator app."}
        </p>
        {message && (
          <p className="banner" role="alert" data-tone="error">
            {message}
          </p>
        )}
        {at === "password" ? (
          <>
            <label className="control">
              <span>Email</span>
              <input type="email" autoComplete="username" name="email" required />
            </label>
            <label className="control">
              <span>Password</span>
              <input type="password" autoComplete="current-password" name="password" required />
            </label>
          </>
        ) : (
          <>
            {at === "enroll" && (
              <div className="authenticator">
                {setup ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={setup.qr} width={232} height={232} alt="QR code for your authenticator app" />
                ) : (
                  <span className="placeholder" />
                )}
                {setup && (
                  <details>
                    <summary>Can’t scan it?</summary>
                    <p className="hint">
                      On this device, <a href={setup.uri}>open your authenticator app</a>. Or add this key by hand; don’t share it.
                    </p>
                    <code className="mono">{setup.secret}</code>
                  </details>
                )}
              </div>
            )}
            <label className="control">
              <span>One-time code</span>
              <input
                ref={field}
                className="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                placeholder="000000"
                required
              />
            </label>
          </>
        )}
        <button
          className="button button-primary button-block"
          disabled={!ready || busy || (at === "enroll" && !setup)}
        >
          {busy && <span className="spinner" aria-hidden="true" />}
          {at === "password" ? "Sign in" : at === "enroll" ? "Turn on and continue" : "Continue"}
        </button>
        {at !== "password" && (
          <button
            type="button"
            className="link restart"
            disabled={busy}
            onClick={() =>
              void attempt(async () => {
                await send({ action: "logout" });
                setSetup(undefined);
                setAt("password");
              })
            }
          >
            Use another account
          </button>
        )}
      </form>
    </main>
  );
}
