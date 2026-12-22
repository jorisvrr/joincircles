"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Orbit } from "@/components/brand";
import { Password } from "./join-form";
import { acceptInvite, checkInviteCode, sendInviteCode, type InviteResult } from "@/lib/actions/invite";
import { digits, unusable, validDigits, type Unusable } from "@/lib/invite-link";

type Step = "welcome" | "email" | "code" | "password";
const order: Step[] = ["welcome", "email", "code", "password"];

/** An invitation that can't be used, in words, with the one sensible way on. */
export function Gone({ kind }: { kind: Unusable }) {
  const [title, text] = unusable[kind];
  return (
    <div className="invite-step" data-gone={kind}>
      <div className="mark">
        <Orbit />
      </div>
      <h1>{title}</h1>
      <p className="lede">{text}</p>
      <div className="links">
        {kind === "redeemed" ? <a href="/app">Sign in</a> : <a href="/apply">Apply for membership</a>}
        <a href="/">circles</a>
      </div>
    </div>
  );
}

/**
 * Accepting an invitation, one question at a time: accept, the address, the code sent to it, a
 * password. Each step is an entry in the browser's history, so Back (and Instagram's back arrow)
 * returns to the step before without losing what was typed. Setting up the profile follows in
 * Circles itself.
 */
export function InviteFlow({ token, name, bound, until }: { token: string; name: string; bound: string | null; until: string }) {
  const [step, setStep] = useState<Step>("welcome");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [sentTo, setSentTo] = useState("");
  const [gone, setGone] = useState<Unusable>();
  const [busy, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  useEffect(() => {
    history.replaceState({ step: "welcome" }, "");
    const back = (event: PopStateEvent) => {
      const to = (event.state?.step as Step) ?? "welcome";
      setError(undefined);
      setStep(order.includes(to) ? to : "welcome");
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  /* A new step is announced by moving focus to its title; the first screen keeps the page's own focus. */
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step, gone]);

  const go = (to: Step) => {
    setError(undefined);
    setNotice(undefined);
    history.pushState({ step: to }, "");
    setStep(to);
  };
  const answer = (result: InviteResult | void, next?: Step) => {
    if (!result) return;
    if (result.gone) return setGone(result.gone);
    if (result.error) return setError(result.error);
    if (next) go(next);
  };
  const ask = () =>
    start(async () => {
      setNotice(undefined);
      const result = await sendInviteCode(token, email);
      if (result.ok) {
        setCode("");
        setSentTo(bound ?? email.trim().toLowerCase());
        if (step === "code") {
          setError(undefined);
          setNotice("A new code is on its way. Only the newest one works.");
        }
      }
      answer(result, step === "code" ? undefined : "code");
    });
  const check = (value: string) =>
    start(async () => {
      const result = await checkInviteCode(token, email, value);
      /* Once the code is right, the full address may be shown: it is the one to sign in with. */
      if (result.email) setSentTo(result.email);
      answer(result, "password");
    });

  if (gone) return <Gone kind={gone} />;
  const alert = error ? (
    <p className="notice error" role="alert">
      {error}
    </p>
  ) : (
    notice && (
      <p className="notice success" role="status">
        {notice}
      </p>
    )
  );

  return (
    <div className="invite-step" key={step} aria-busy={busy}>
      {step === "welcome" && (
        <>
          <div className="mark">
            <Orbit draw />
          </div>
          <p className="invite-eyebrow">A personal invitation</p>
          <h1 ref={heading} tabIndex={-1}>
            You’re invited.
          </h1>
          <p className="lede">
            {name ? `${name}, you’ve` : "You’ve"} been personally invited to join Circles. A private network for people building, creating and
            connecting across industries.
          </p>
          <button type="button" className="btn primary block" onClick={() => go("email")}>
            Accept invitation <span aria-hidden="true">→</span>
          </button>
          <p className="fine">Valid until {until}. It works once, for one membership.</p>
          <div className="links">
            <a href="/app">Already a member? Sign in</a>
          </div>
        </>
      )}

      {step === "email" && (
        <form
          className="form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            ask();
          }}
        >
          <Progress at={1} />
          <h1 ref={heading} tabIndex={-1}>
            Your email
          </h1>
          {bound ? (
            <p className="lede">
              This invitation is for <strong className="address">{bound}</strong>. We’ll send a code there to confirm it’s you.
            </p>
          ) : (
            <>
              <p className="lede">We’ll send a code to confirm it. It becomes the address you sign in with.</p>
              <label className="field">
                <span>Email</span>
                <input
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="email"
                  enterKeyHint="send"
                  maxLength={254}
                  required
                />
              </label>
            </>
          )}
          {alert}
          <button type="submit" className="btn primary block" disabled={busy || (!bound && !email.trim())}>
            {busy ? "Sending…" : bound ? "Send my code" : "Send code"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form
          className="form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            check(code);
          }}
        >
          <Progress at={2} />
          <h1 ref={heading} tabIndex={-1}>
            Check your email
          </h1>
          <p className="lede">
            Enter the six-digit code we sent to <strong className="address">{sentTo || bound || email}</strong>. It works for 15 minutes.
          </p>
          <label className="field">
            <span>Code</span>
            <input
              name="code"
              className="code"
              value={code}
              onChange={(e) => {
                const value = digits(e.target.value);
                setCode(value);
                /* Six digits, typed or pasted from the email, are checked straight away. */
                if (validDigits(value) && !busy) check(value);
              }}
              autoComplete="one-time-code"
              inputMode="numeric"
              enterKeyHint="go"
              pattern="[0-9]*"
              maxLength={7}
              placeholder="000000"
              required
            />
          </label>
          {alert}
          <button type="submit" className="btn primary block" disabled={busy || !validDigits(code)}>
            {busy ? "Checking…" : "Continue"}
          </button>
          <div className="links">
            <button type="button" className="link" disabled={busy} onClick={ask}>
              Send a new code
            </button>
            {!bound && (
              <button type="button" className="link" disabled={busy} onClick={() => history.back()}>
                Use another address
              </button>
            )}
          </div>
        </form>
      )}

      {step === "password" && (
        <form
          className="form"
          method="post"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            start(async () => answer(await acceptInvite(token, email, code, data)));
          }}
        >
          <Progress at={3} />
          <h1 ref={heading} tabIndex={-1}>
            Choose a password
          </h1>
          <p className="lede">You’ll sign in with {sentTo || bound || email} and this password.</p>
          <input type="email" name="username" value={sentTo || email} autoComplete="username" readOnly hidden />
          <Password label="Password" />
          <label className="check">
            <input type="checkbox" name="terms" required />
            <span>
              I’ve read the <a className="link" href="/app/rules" target="_blank">house rules</a> and{" "}
              <a className="link" href="/app/privacy" target="_blank">how Circles uses my information</a>. Members will see my profile as I set
              it up next.
            </span>
          </label>
          {alert}
          <button type="submit" className="btn primary block" disabled={busy}>
            {busy ? "Creating your membership…" : "Create my membership"}
          </button>
        </form>
      )}
    </div>
  );
}

function Progress({ at }: { at: number }) {
  return (
    <p className="invite-progress">
      <span className="sr-only">Step {at} of 3</span>
      {[1, 2, 3].map((n) => (
        <i key={n} aria-hidden="true" data-done={n <= at || undefined} />
      ))}
    </p>
  );
}
