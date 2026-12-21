"use client";
import {
  ViewTransition,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import {
  FORM,
  NOTICE,
  fields,
  sources,
  submission,
  countryCode,
  display,
  type Field,
} from "@/lib/application";
import {
  firstName,
  inputs,
  interludeAfter,
  longText,
  questions,
  reviewLabels,
  sections,
  type Interlude,
  type Question,
} from "./questions";
import {
  Arrow,
  Back,
  Check,
  Chevron,
  Close,
  Instagram,
  Orbit,
  Reveal,
  SharedOrbit,
} from "./brand";
import { blank, clearDraft, loadDraft, saveDraft, type Answers } from "./draft";
import { PlaceFields } from "./places";
import { site } from "@/lib/site";

type Mode = "live" | "test" | "closed";
type Direction = "forward" | "back";
/** What each browser history entry made by the flow remembers. */
type Entry = { circles: number; idx: number; after?: Field; edit?: true };

const last = questions.length; // index of the review screen
const done = last + 1;

/* True once the flow has been shown in this document, or when it was reached by an
   in-app link rather than loaded directly. False during the server render and during
   hydration of a direct visit, so both render the same markup. */
let shown = false;
function arrivedInApp() {
  if (typeof window === "undefined") return false;
  const first = performance.getEntriesByType("navigation")[0];
  /* During an in-app navigation the address bar still shows the previous page. */
  const loadedHere = !first || new URL(first.name).pathname === "/apply";
  return shown || !loadedHere;
}

export function Wizard({
  mode,
  production = false,
}: {
  mode: Mode;
  /** On the public site, a closed intake means “not open yet”, never “preview”. */
  production?: boolean;
}) {
  const open = !(production && mode === "closed");
  const [step, setStep] = useState(-1);
  const [direction, setDirection] = useState<Direction>("forward");
  const [interlude, setInterlude] = useState<Interlude | null>(null);
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState<Answers>(blank);
  const [ack, setAck] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<Field | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [receipt, setReceipt] = useState<{ name: string; at: Date } | null>(
    null,
  );

  const request = useRef("");
  const previous = useRef<Answers | null>(null);
  const fax = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const saving = useRef(false);
  const keepTyping = useRef(false);
  /* Arriving from the landing page, the Orbit is already drawn: it carries across. */
  const [arrived] = useState(arrivedInApp);
  useEffect(() => {
    shown = true;
  }, []);
  const live = useRef({ step, answers, editing, submitted: false });
  live.current = { ...live.current, step, answers, editing };

  /* Restore a draft, and make the current history entry describe this screen. */
  useEffect(() => {
    const draft = open ? loadDraft(last) : null;
    const here = history.state as Partial<Entry> | null;
    let at = -1;
    if (draft) {
      setAnswers(draft.answers);
      setEditing(draft.editing);
      setAck(draft.ack);
      setMarketing(draft.marketing);
      request.current = draft.id;
      at = draft.step;
      setStep(at);
    }
    record(
      { circles: at, idx: here?.idx ?? 0, edit: draft?.editing || undefined },
      true,
    );
    setReady(true);
  }, []);

  /* Persist every change while a question or the review is showing. */
  useEffect(() => {
    if (!ready || step < 0 || step > last) return;
    request.current ||= crypto.randomUUID();
    saveDraft({ answers, ack, marketing, step, editing, id: request.current });
  }, [ready, answers, ack, marketing, step, editing]);

  /* Browser back and forward (iOS swipe, Instagram’s arrow) move between screens. */
  useEffect(() => {
    function onPop(event: PopStateEvent) {
      const entry = event.state as Partial<Entry> | null;
      if (live.current.submitted) {
        location.replace("/");
        return;
      }
      if (!entry || !Number.isInteger(entry.circles)) return;
      const target = entry.circles!;
      if (target < -1 || target > last) return;
      if (live.current.editing && !saving.current && previous.current)
        setAnswers(previous.current);
      saving.current = false;
      setDirection(target < live.current.step ? "back" : "forward");
      setEditing(!!entry.edit);
      setInterlude(
        entry.after ? interludeAfter(entry.after, live.current.answers) : null,
      );
      setError("");
      setInvalid(null);
      setDiscarding(false);
      setStep(target);
    }
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  /* Move focus to the new screen: its first field when the keyboard is in use, else its title. */
  useEffect(() => {
    if (!ready) return;
    const field = form.current?.querySelector<HTMLElement>(
      "input.input, textarea.input",
    );
    const typing =
      field &&
      !interlude &&
      (keepTyping.current || matchMedia("(pointer: fine)").matches);
    keepTyping.current = false;
    (typing ? field : heading.current)?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step, interlude, ready]);

  function record(entry: Entry, replace = false) {
    try {
      /* Keep what the router stored on this entry. The first write can run before
         Next.js patches history (child effects run first); without its markers,
         Back would reload the page instead of moving between screens. */
      const kept = (history.state ?? {}) as Record<string, unknown>;
      const own = {
        circles: entry.circles,
        idx: entry.idx,
        after: entry.after,
        edit: entry.edit,
      };
      history[replace ? "replaceState" : "pushState"]({ ...kept, ...own }, "");
    } catch {
      /* History can be unavailable in some embedded views; the flow still works. */
    }
  }
  function index() {
    return (history.state as Partial<Entry> | null)?.idx ?? 0;
  }
  function go(
    target: number,
    {
      replace = false,
      edit = false,
      after,
      dir = target < step ? "back" : "forward",
    }: {
      replace?: boolean;
      edit?: boolean;
      after?: Field;
      dir?: Direction;
    } = {},
  ) {
    record(
      {
        circles: target,
        idx: replace ? index() : index() + 1,
        after,
        edit: edit || undefined,
      },
      replace,
    );
    setError("");
    setInvalid(null);
    setDiscarding(false);
    setDirection(dir);
    setEditing(edit);
    setInterlude(after ? interludeAfter(after, answers) : null);
    setStep(target);
  }
  function back() {
    if (busy) return;
    if (index() > 0) {
      history.back();
      return;
    }
    if (editing && previous.current) setAnswers(previous.current);
    go(editing ? last : Math.max(-1, step - 1), { replace: true, dir: "back" });
  }
  function clear() {
    clearDraft();
    setAnswers(blank);
    setAck(false);
    setMarketing(false);
    request.current = "";
  }
  function change(key: Field, value: string | string[]) {
    setError("");
    setInvalid(null);
    request.current = "";
    setAnswers((current) => ({
      ...current,
      [key]: value,
      ...(key === "source" && value !== sources[0] ? { referral: "" } : {}),
    }));
  }

  function place(change: Partial<Answers>) {
    setError("");
    setInvalid(null);
    request.current = "";
    setAnswers((current) => ({ ...current, ...change }));
  }

  const q: Question | undefined = questions[step];
  function forward() {
    if (!q) return;
    for (const key of q.fields) {
      const check = fields[key].safeParse(answers[key]);
      if (!check.success) {
        setError(check.error.issues[0].message);
        setInvalid(key);
        document.getElementById(key)?.focus();
        return;
      }
    }
    if (q.fields.includes("country") && !answers.countryCode) {
      const code = countryCode(String(answers.country));
      if (!code) {
        setError("Choose a country from the list.");
        setInvalid("country");
        document.getElementById("country")?.focus();
        return;
      }
      place({ countryCode: code });
    }
    keepTyping.current = !!document.activeElement?.matches("input.input");
    if (editing) {
      saving.current = true;
      if (index() > 0 && (history.state as Partial<Entry>)?.edit)
        history.back();
      else go(last, { replace: true });
      return;
    }
    const after = interludeAfter(q.fields[0], answers)
      ? q.fields[0]
      : undefined;
    go(step + 1, { after });
  }
  function edit(target: number) {
    previous.current = answers;
    go(target, { edit: true });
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
      if (target >= 0 && key) {
        edit(target);
        setError("Please check this answer before submitting.");
        setInvalid(key);
      } else {
        setError(
          !ack
            ? "Please confirm you’ve read the privacy notice."
            : "Please check your answers before submitting.",
        );
        if (!ack) {
          const box = document.getElementById("acknowledge");
          box?.focus({ preventScroll: true });
          box?.closest("label")?.scrollIntoView({
            block: "center",
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
          });
        }
      }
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
        live.current.submitted = true;
        setReceipt({
          name: firstName(String(answers.fullName)),
          at: new Date(),
        });
        clear();
        go(done, { replace: true });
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

  /* ───────── Introduction and receipt ───────── */
  if (step < 0)
    return (
      <ViewTransition enter="page-in" default="none">
        <main className="story" key="intro">
          <div
            className="ambient"
            aria-hidden="true"
            style={{ "--light": 0.8 } as CSSProperties}
          />
          <div className="top">
            <span />
            <Link className="icon-button" aria-label="Close" href="/">
              <Close />
            </Link>
          </div>
          <section className="body">
            <SharedOrbit draw={!arrived} />
            <h1 className="headline" tabIndex={-1} ref={heading}>
              <Reveal text="A different kind of connection." delay={300} />
            </h1>
            <p
              className="lede enter"
              style={{ "--delay": "650ms" } as CSSProperties}
            >
              Membership is by application. Tell us who you are, what you’re
              working on and what you hope to find.
            </p>
            <div
              className="notes enter"
              style={{ "--delay": "800ms" } as CSSProperties}
            >
              {open && (
                <p className="footnote">
                  About four minutes. Your answers stay in this tab until you
                  send them.
                </p>
              )}
              {!open ? (
                <p className="footnote">
                  Applications aren’t open yet. Follow @{site.instagram.handle}{" "}
                  on Instagram for the opening.
                </p>
              ) : (
                mode !== "live" && (
                  <p className="footnote">
                    Preview · Use fictional details only.
                    {mode === "closed" ? " Submissions are closed." : ""}
                  </p>
                )
              )}
            </div>
          </section>
          <div className="actions">
            {open ? (
              <button
                className="button button-primary button-block"
                onClick={() => ready && go(0)}
              >
                Begin application
              </button>
            ) : (
              <a
                className="button button-primary button-block"
                href={site.instagram.url}
                rel="noreferrer"
                target="_blank"
              >
                Follow on Instagram
              </a>
            )}
          </div>
        </main>
      </ViewTransition>
    );
  if (step === done)
    return (
      <main className="story received" key="done">
        <div
          className="ambient"
          aria-hidden="true"
          style={{ "--light": 0.7 } as CSSProperties}
        />
        <div className="top">
          <span />
          <Link className="icon-button" aria-label="Close" href="/">
            <Close />
          </Link>
        </div>
        <section className="body">
          <Orbit draw />
          <p className="eyebrow enter">Application received</p>
          <h1 className="headline" tabIndex={-1} ref={heading}>
            <Reveal
              text={
                receipt?.name
                  ? "Thank you, " + receipt.name + "."
                  : "Thank you."
              }
              delay={200}
            />
          </h1>
          <p
            className="lede enter"
            style={{ "--delay": "500ms" } as CSSProperties}
          >
            Your application is in. Here’s what happens next.
          </p>
          <ol className="timeline">
            <li className="done" style={{ "--i": 0 } as CSSProperties}>
              <span className="dot">
                <Check size={12} />
              </span>
              <div>
                <strong>Submitted</strong>
                <span>
                  {(receipt?.at ?? new Date()).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "long",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </li>
            <li className="active" style={{ "--i": 1 } as CSSProperties}>
              <span className="dot" />
              <div>
                <strong>Review</strong>
                <span>Read in full by a person, alongside any referral.</span>
              </div>
            </li>
            <li className="pending" style={{ "--i": 2 } as CSSProperties}>
              <span className="dot" />
              <div>
                <strong>Decision</strong>
                <span>We’ll be in touch by email.</span>
              </div>
            </li>
          </ol>
          {mode === "test" && (
            <p className="footnote">Test application only.</p>
          )}
        </section>
        <div className="actions">
          <div className="follow">
            <Instagram>Follow Circles on Instagram</Instagram>
          </div>
        </div>
      </main>
    );

  /* ───────── Interlude ───────── */
  if (interlude)
    return (
      <main className="story" key={"interlude-" + step}>
        <div
          className="ambient"
          aria-hidden="true"
          style={{ "--light": 1 } as CSSProperties}
        />
        <div className="top">
          <button
            className="icon-button"
            type="button"
            aria-label="Back"
            onClick={back}
          >
            <Back />
          </button>
        </div>
        <section className="body">
          <h1 className="headline" tabIndex={-1} ref={heading}>
            <Reveal text={interlude.headline} />
          </h1>
          <p
            className="lede enter"
            style={{ "--delay": "450ms" } as CSSProperties}
          >
            {interlude.detail}
          </p>
        </section>
        <div className="actions">
          <button
            className="button button-primary button-block"
            onClick={() => {
              record({ circles: step, idx: index() }, true);
              setInterlude(null);
              setDirection("forward");
            }}
          >
            Continue
          </button>
        </div>
      </main>
    );

  /* ───────── Questions and review ───────── */
  const progress = q ? (step + 1) / (last + 1) : 1;
  const label = busy
    ? "Submitting"
    : !q
      ? "Submit application"
      : editing
        ? "Save changes"
        : q.optional && !q.fields.some((k) => String(answers[k]).trim())
          ? "Skip"
          : "Continue";
  return (
    <main className="flow" data-review={!q || undefined}>
      <div
        className="progress"
        role="progressbar"
        aria-label="Application progress"
        aria-valuemin={0}
        aria-valuemax={last + 1}
        aria-valuenow={step + 1}
        aria-valuetext={q ? `Question ${step + 1} of ${last}` : "Review"}
      >
        <span style={{ "--value": progress } as CSSProperties} />
      </div>
      <nav className="flow-bar" aria-label="Application">
        <button
          className="nav-link"
          type="button"
          disabled={busy}
          onClick={back}
          aria-label={editing ? "Cancel changes" : undefined}
        >
          <Back />
          <span>{editing ? "Cancel" : "Back"}</span>
        </button>
        <span className="count" aria-hidden="true">
          {q ? `${step + 1} of ${last}` : "Review"}
        </span>
        <Link className="nav-link" href="/" aria-label="Close and keep draft">
          <span>Close</span>
          <Close />
        </Link>
      </nav>
      <form
        ref={form}
        key={step}
        data-step={step}
        data-direction={direction}
        method="post"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (q) forward();
          else void send();
        }}
        onKeyDown={(e) => {
          // Enter continues from choices; ⌘/Ctrl + Enter from a written answer.
          const target = e.target as HTMLElement;
          if (e.key !== "Enter" || e.nativeEvent.isComposing || !q) return;
          const area = target.tagName === "TEXTAREA";
          if (
            area
              ? !(e.metaKey || e.ctrlKey)
              : !target.matches("input[type=radio], input[type=checkbox]")
          )
            return;
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }}
      >
        <div className="question">
          <p className="eyebrow section">
            {q
              ? sections.find((x) => x.fields.includes(q.fields[0]))?.title
              : "Before you send"}
          </p>
          <h1 className="title" id="question" ref={heading} tabIndex={-1}>
            {q?.title ?? "Review your application"}
          </h1>
          <p className="lede" id="hint">
            {q?.hint ?? "Select any answer to change it."}
          </p>
          {q ? (
            <>
              <QuestionFields
                q={q}
                answers={answers}
                invalid={invalid}
                error={!!error}
                change={change}
                place={place}
              />
              {error && (
                <p className="message inline" id="error" role="alert">
                  {error}
                </p>
              )}
            </>
          ) : (
            <div className="review-body">
              {sections.map((section) => (
                <section
                  className="group"
                  key={section.title}
                  aria-labelledby={"g-" + section.title}
                >
                  <h2 className="eyebrow" id={"g-" + section.title}>
                    {section.title}
                  </h2>
                  <div className="rows">
                    {section.fields.map((k) =>
                      k === "referral" &&
                      answers.source !== sources[0] ? null : (
                        <button
                          type="button"
                          className="row"
                          key={k}
                          disabled={busy}
                          onClick={() =>
                            edit(
                              questions.findIndex((x) => x.fields.includes(k)),
                            )
                          }
                        >
                          <span className="k">{reviewLabels[k]}</span>
                          <span
                            className={
                              "v" + (display(answers[k]) ? "" : " empty")
                            }
                          >
                            {(k === "city" && answers.region
                              ? answers.city + ", " + answers.region
                              : display(answers[k])) || "Not added"}
                          </span>
                          <Chevron />
                        </button>
                      ),
                    )}
                  </div>
                </section>
              ))}
              <div className="consent">
                <p>
                  Only authorised reviewers can see your answers. We use them to
                  consider your application and to contact you. Read the{" "}
                  <Link href="/privacy?from=apply">privacy notice</Link>.
                </p>
                <label className="check">
                  <input
                    type="checkbox"
                    id="acknowledge"
                    checked={ack}
                    disabled={busy}
                    aria-invalid={!!error && !ack}
                    onChange={(e) => {
                      setAck(e.target.checked);
                      setError("");
                    }}
                  />
                  <span>I’ve read the privacy notice.</span>
                  <span className="box">
                    <Check />
                  </span>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={marketing}
                    disabled={busy}
                    onChange={(e) => {
                      request.current = "";
                      setMarketing(e.target.checked);
                    }}
                  />
                  <span>Email me occasional Circles news. Optional.</span>
                  <span className="box">
                    <Check />
                  </span>
                </label>
                <input
                  type="text"
                  name="companyFax"
                  ref={fax}
                  className="sr-only"
                  autoComplete="off"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                {mode !== "live" && (
                  <p className="footnote">
                    {mode === "closed"
                      ? "Preview only. Submissions are closed."
                      : "Test database. Use fictional details only."}
                  </p>
                )}
                <div className="discard" aria-live="polite">
                  {discarding ? (
                    <>
                      <span>Discard all answers?</span>
                      <button
                        type="button"
                        className="button-quiet danger"
                        onClick={() => {
                          clear();
                          go(-1, { replace: true, dir: "back" });
                        }}
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        className="button-quiet"
                        onClick={() => setDiscarding(false)}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="button-quiet"
                      disabled={busy}
                      onClick={() => setDiscarding(true)}
                    >
                      Discard draft
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="form-actions">
          {error && !q && (
            <p className="message" id="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button button-primary"
            type="submit"
            disabled={busy || (!q && mode === "closed")}
            aria-busy={busy || undefined}
          >
            {busy && <span className="spinner" aria-hidden="true" />}
            {label}
            {!busy && <Arrow />}
          </button>
          {q && (
            <span className="enter-hint" aria-hidden="true">
              {q.fields.some((k) => !inputs[k] && !q.choices)
                ? (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl") +
                  " Enter ↵"
                : "Enter ↵"}
            </span>
          )}
        </div>
      </form>
    </main>
  );
}

function QuestionFields({
  q,
  answers,
  invalid,
  error,
  change,
  place,
}: {
  q: Question;
  answers: Answers;
  invalid: Field | null;
  error: boolean;
  change: (key: Field, value: string | string[]) => void;
  place: (change: Partial<Answers>) => void;
}) {
  const first = q.fields[0];
  const textFields = q.fields.filter(
    (k) =>
      !(q.choices && k === first) &&
      !(k === "referral" && answers.source !== sources[0]),
  );
  const single = textFields.length === 1 && !q.choices;
  if (first === "city")
    return (
      <fieldset aria-labelledby="question" aria-describedby="hint">
        <PlaceFields
          value={{
            city: String(answers.city),
            region: String(answers.region),
            country: String(answers.country),
            countryCode: String(answers.countryCode),
          }}
          onChange={place}
          invalid={error ? invalid : null}
          describedBy="error"
        />
      </fieldset>
    );
  return (
    <fieldset aria-labelledby="question" aria-describedby="hint">
      {q.choices && (
        <div className={q.chips ? "chips" : "choices"}>
          {q.choices.map((choice, i) => {
            const value = answers[first];
            const checked = Array.isArray(value)
              ? value.includes(choice)
              : value === choice;
            return (
              <label className={q.chips ? "chip" : "choice"} key={choice}>
                <input
                  type={q.multi ? "checkbox" : "radio"}
                  id={i === 0 ? first : undefined}
                  name={first}
                  value={choice}
                  checked={checked}
                  aria-describedby={
                    error && invalid === first ? "error" : undefined
                  }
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
                <span className="tick" aria-hidden="true">
                  <Check size={q.chips ? 11 : 13} />
                </span>
              </label>
            );
          })}
        </div>
      )}
      {textFields.map((k, n) => {
        const spec = inputs[k];
        const value = String(answers[k]);
        const props = {
          id: k,
          name: k,
          value,
          className: "input",
          "aria-invalid": invalid === k || undefined,
          "aria-describedby": error && invalid === k ? "error" : undefined,
          onChange: (
            e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
          ) => change(k, e.target.value),
        };
        if (!spec)
          return (
            <div className="field" key={k}>
              <textarea
                {...props}
                aria-labelledby="question"
                placeholder="Your answer"
                maxLength={longText}
                rows={6}
              />
              {value.length > longText - 200 && (
                <span
                  className="counter"
                  data-low={value.length > longText - 40 || undefined}
                >
                  {longText - value.length} characters left
                </span>
              )}
            </div>
          );
        const lastInput = n === textFields.length - 1;
        return (
          <label
            className={"field" + (k === "referral" ? " reveal-field" : "")}
            key={k}
          >
            <span className={single ? "sr-only" : "label"}>
              {spec.label}
              {spec.optional && <small> · Optional</small>}
            </span>
            <input
              {...props}
              type={spec.type || "text"}
              inputMode={spec.inputMode}
              autoCapitalize={spec.type || k === "instagram" ? "none" : "words"}
              autoCorrect={spec.type || k === "instagram" ? "off" : undefined}
              spellCheck={spec.type || k === "instagram" ? false : undefined}
              autoComplete={spec.autoComplete || "off"}
              placeholder={spec.placeholder}
              maxLength={spec.max}
              enterKeyHint={lastInput ? "go" : "next"}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || lastInput || e.nativeEvent.isComposing)
                  return;
                e.preventDefault();
                document.getElementById(textFields[n + 1])?.focus();
              }}
            />
          </label>
        );
      })}
    </fieldset>
  );
}
