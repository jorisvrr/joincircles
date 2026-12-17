"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  FORM,
  NOTICE,
  fields,
  keys,
  labels,
  sources,
  submission,
  display,
  type Field,
} from "@/lib/application";
import { inputs, questions } from "./questions";
import { Instagram, Orbit } from "./brand";

const storageKey = "circles-" + FORM + "-" + NOTICE;
const last = questions.length;
type Draft = Record<Field, string | string[]>;
const blank = Object.fromEntries(
  keys.map((k) => [k, k === "industries" || k === "benefits" ? [] : ""]),
) as Draft;

export function Wizard({ mode }: { mode: "live" | "test" | "closed" }) {
  const [step, setStep] = useState(-1);
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState<Draft>(blank);
  const [ack, setAck] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef("");
  const previous = useRef<Draft | null>(null);
  const fax = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      if (
        saved &&
        saved.expires > Date.now() &&
        Number.isInteger(saved.step) &&
        saved.step >= 0 &&
        saved.step <= last &&
        keys.every((k) =>
          Array.isArray(blank[k])
            ? Array.isArray(saved.answers[k]) &&
              saved.answers[k].every((v: unknown) => typeof v === "string")
            : typeof saved.answers[k] === "string",
        )
      ) {
        setAnswers(saved.answers);
        setStep(saved.step);
        setEditing(!!saved.editing);
        setAck(saved.ack === true);
        setMarketing(saved.marketing === true);
        request.current = saved.id;
      } else sessionStorage.removeItem(storageKey);
    } catch {
      /* Storage may be disabled in an embedded browser. */
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || step === -1 || step > last) return;
    request.current ||= crypto.randomUUID();
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          answers,
          ack,
          marketing,
          step,
          editing,
          id: request.current,
          expires: Date.now() + 86400000,
        }),
      );
    } catch {}
  }, [ready, answers, ack, marketing, step, editing]);
  useEffect(() => {
    if (!ready) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step, ready]);
  function go(i: number, edit = false) {
    if (edit) previous.current = answers;
    setError("");
    setStep(i);
    setEditing(edit);
  }
  function clear() {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    setAnswers(blank);
    setAck(false);
    setMarketing(false);
    request.current = "";
  }
  function change(key: Field, value: string | string[]) {
    setError("");
    request.current = "";
    setAnswers({
      ...answers,
      [key]: value,
      ...(key === "source" && value !== sources[0] ? { referral: "" } : {}),
    });
  }
  const q = questions[step];
  function forward() {
    for (const key of q.fields) {
      const check = fields[key].safeParse(answers[key]);
      if (!check.success) {
        setError(check.error.issues[0].message);
        document.getElementById(key)?.focus();
        return;
      }
    }
    go(editing ? last : step + 1);
  }
  async function send() {
    if (sending.current || mode === "closed") return;
    const parsed = submission.safeParse({
      answers,
      acknowledged: ack,
      marketing,
      companyFax: fax.current?.value,
      requestId: request.current,
      formVersion: FORM,
      noticeVersion: NOTICE,
    });
    if (!parsed.success) {
      const key = parsed.error.issues[0].path[1] as Field;
      const target = questions.findIndex((item) => item.fields.includes(key));
      if (target >= 0) go(target, true);
      setError(
        !ack
          ? "Please acknowledge the privacy notice."
          : "Please check your answers before submitting.",
      );
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok && (await res.json()).stored === true) {
        clear();
        go(last + 1);
        return;
      }
      if (res.status === 409)
        setError(
          "We couldn’t submit these details. If you’ve already applied, contact us through the privacy page to make changes.",
        );
      else if (res.status === 429)
        setError("Too many attempts. Please wait 15 minutes and try again.");
      else if (res.status === 400)
        setError(
          "Please check your details and reload if the form has changed.",
        );
      else throw new Error();
    } catch {
      setError(
        "We couldn’t confirm receipt. Your answers are still here. Please try again.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  if (step < 0 || step > last) {
    const done = step > last;
    return (
      <main className="story" key={step}>
        <Link className="round close" aria-label="Close" href="/">
          ×
        </Link>
        <section>
          <Orbit />
          <h1 tabIndex={-1} ref={heading}>
            {done
              ? "Application received."
              : "It starts with the people around you."}
          </h1>
          {done ? (
            <>
              <p>
                Thank you for taking the time to introduce yourself. We’re
                preparing the first Circles membership intake and will be in
                touch as we progress.
              </p>
              {mode === "test" && <p>Test application only.</p>}
            </>
          ) : (
            <>
              <p>
                Circles is a private network for people building, creating and
                exploring what comes next.
              </p>
              <p>
                Membership is by application. We’d like to know who you are,
                what you’re working on and what you hope to find here.
              </p>
              <small>About four minutes. Your draft stays in this tab.</small>
              {mode !== "live" && (
                <small>
                  Preview · Use fictional details only.
                  {mode === "closed" ? " Submissions are closed." : ""}
                </small>
              )}
            </>
          )}
        </section>
        {done ? (
          <Instagram>Follow Circles on Instagram</Instagram>
        ) : (
          <button className="primary" disabled={!ready} onClick={() => go(0)}>
            Begin application
          </button>
        )}
      </main>
    );
  }
  const first = q?.fields[0];
  return (
    <main className="wizard">
      <nav aria-label="Application">
        <button
          className="round"
          type="button"
          aria-label="Back"
          disabled={busy}
          onClick={() => {
            if (editing && previous.current) setAnswers(previous.current);
            go(editing ? last : step - 1);
          }}
        >
          <svg
            width="22"
            height="22"
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.4"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <progress
          aria-label="Application progress"
          value={step + 1}
          max={last + 1}
        />
        <Link className="round" aria-label="Close and keep draft" href="/">
          ×
        </Link>
      </nav>
      <form
        key={step}
        method="post"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (q) forward();
          else void send();
        }}
      >
        <div className="question">
          <h1 id="question" ref={heading} tabIndex={-1}>
            {q?.title ?? "Review your application"}
          </h1>
          <p id="hint">{q?.hint ?? "Select an answer to change it."}</p>
          {q ? (
            <fieldset aria-labelledby="question" aria-describedby="hint">
              {q.choices && (
                <div className="choices" data-chips={first === "industries"}>
                  {q.choices.map((choice, i) => {
                    const value = answers[first],
                      checked = Array.isArray(value)
                        ? value.includes(choice)
                        : value === choice;
                    return (
                      <label key={choice}>
                        <input
                          type={q.multi ? "checkbox" : "radio"}
                          id={i === 0 ? first : undefined}
                          name={first}
                          value={choice}
                          checked={checked}
                          onChange={() =>
                            change(
                              first,
                              Array.isArray(value)
                                ? checked
                                  ? value.filter((v) => v !== choice)
                                  : [...value, choice]
                                : choice,
                            )
                          }
                        />
                        <span>{choice}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              {q.fields.map((k) => {
                if (
                  (q.choices && k === first) ||
                  (k === "referral" && answers.source !== sources[0])
                )
                  return null;
                const spec = inputs[k];
                const props = {
                  id: k,
                  name: k,
                  value: answers[k],
                  onChange: (
                    e: React.ChangeEvent<
                      HTMLInputElement | HTMLTextAreaElement
                    >,
                  ) => change(k, e.target.value),
                  "aria-describedby": error ? "error" : undefined,
                };
                return spec ? (
                  <label className="field" key={k}>
                    {labels[k]}
                    {spec.optional ? " (optional)" : ""}
                    <input
                      {...props}
                      type={spec.type || "text"}
                      autoCapitalize={
                        spec.type || k === "instagram" ? "none" : "words"
                      }
                      autoComplete={spec.autoComplete || "off"}
                      placeholder={spec.placeholder}
                      maxLength={spec.max}
                      enterKeyHint={q.fields.at(-1) === k ? "go" : "next"}
                    />
                  </label>
                ) : (
                  <textarea
                    key={k}
                    {...props}
                    aria-label={labels[k]}
                    placeholder="Your answer"
                    maxLength={1200}
                    rows={6}
                  />
                );
              })}
            </fieldset>
          ) : (
            <>
              <div className="review">
                {questions.map((item, i) =>
                  item.fields.map((k) =>
                    k === "referral" && answers.source !== sources[0] ? null : (
                      <button
                        type="button"
                        key={k}
                        disabled={busy}
                        onClick={() => go(i, true)}
                      >
                        <span>{labels[k]}</span>
                        <strong>{display(answers[k]) || "—"}</strong>
                        <span>›</span>
                      </button>
                    ),
                  ),
                )}
              </div>
              <div className="consent">
                <p>
                  Only authorised reviewers can see your answers. We use them to
                  consider your application and contact you. Read our{" "}
                  <Link href="/privacy" target="_blank" rel="noopener">
                    privacy notice
                  </Link>
                  .
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={ack}
                    disabled={busy}
                    onChange={(e) => {
                      setAck(e.target.checked);
                      setError("");
                    }}
                  />
                  I’ve read the privacy notice.
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={marketing}
                    disabled={busy}
                    onChange={(e) => {
                      request.current = "";
                      setMarketing(e.target.checked);
                    }}
                  />
                  Email me occasional Circles news (optional).
                </label>
                <input
                  type="text"
                  name="companyFax"
                  ref={fax}
                  className="trap"
                  autoComplete="off"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                {mode !== "live" && (
                  <p>
                    {mode === "closed"
                      ? "Preview only. Submissions are closed."
                      : "Test database. Use fictional details only."}
                  </p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Discard your draft and start again?")) {
                      clear();
                      go(-1);
                    }
                  }}
                >
                  Discard draft
                </button>
              </div>
            </>
          )}
        </div>
        <div className="actions">
          {error && (
            <p id="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="primary"
            disabled={busy || (!q && mode === "closed")}
          >
            {busy
              ? "Submitting…"
              : !q
                ? "Submit application"
                : editing
                  ? "Save changes"
                  : q.optional && !q.fields.some((k) => answers[k])
                    ? "Skip"
                    : "Continue"}
          </button>
        </div>
      </form>
    </main>
  );
}
