"use client";
import { useEffect, useRef, useState } from "react";
import { handleStatus } from "@/lib/actions/auth";
import {
  communities,
  handleAnswer,
  handleProblem,
  industries,
  interests,
  normaliseHandle,
  openTo,
  suggestHandle,
} from "@/lib/platform";

type Values = {
  full_name: string;
  preferred_name: string;
  pronouns: string;
  headline: string;
  company: string;
  industry: string;
  city: string;
  country: string;
  bio: string;
  currently: string;
  communities: string[];
  interests: string[];
  open_to: string[];
  handle: string | null;
};

/** The handle field with live availability, as on iOS: Available, This is your handle, Taken… */
export function HandleField({ initial, name }: { initial: string; name: string }) {
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState(!!initial);
  const [answer, setAnswer] = useState<{ state: string; message?: string }>();
  const last = useRef("");
  const suggested = useRef(false);

  // Suggest first.last from the name until the member types their own.
  useEffect(() => {
    if (touched) return;
    const update = () => {
      const input = document.querySelector<HTMLInputElement>('input[name="full_name"]');
      if (input && !suggested.current) setValue(suggestHandle(input.value || name));
    };
    update();
    const input = document.querySelector<HTMLInputElement>('input[name="full_name"]');
    input?.addEventListener("input", update);
    return () => input?.removeEventListener("input", update);
  }, [touched, name]);

  useEffect(() => {
    const h = normaliseHandle(value);
    const problem = handleProblem(h);
    if (problem) {
      setAnswer(h ? { state: "format", message: problem } : undefined);
      return;
    }
    const timer = setTimeout(async () => {
      last.current = h;
      const result = await handleStatus(h);
      if (last.current === h) setAnswer(result);
    }, 350);
    return () => clearTimeout(timer);
  }, [value]);

  const good = answer?.state === "available" || answer?.state === "yours";
  return (
    <label className="field">
      <span>Handle</span>
      <span className="prefix">
        <b>@</b>
        <input
          name="handle"
          value={value}
          onChange={(e) => {
            setTouched(true);
            suggested.current = true;
            setValue(e.target.value.replace(/^@/, ""));
          }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={31}
          aria-invalid={answer && !good ? true : undefined}
          aria-describedby="handle-hint"
          required
        />
      </span>
      <small id="handle-hint" className={"hint" + (answer ? (good ? " good" : " bad") : "")} aria-live="polite">
        {answer ? (answer.message ?? handleAnswer[answer.state]) : "Your unique name inside Circles, shown as @handle."}
      </small>
    </label>
  );
}

function Chips({ name, options, selected }: { name: string; options: readonly (readonly [string, string])[]; selected: string[] }) {
  return (
    <div className="chips">
      {options.map(([value, label]) => (
        <label className="chip" key={value}>
          <input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} />
          {label}
        </label>
      ))}
    </div>
  );
}

/** Profile fields shared by onboarding and Edit profile. */
export function ProfileFields({ values, full = false }: { values: Values; full?: boolean }) {
  return (
    <>
      <div className="grid2">
        <label className="field">
          <span>Full name</span>
          <input name="full_name" defaultValue={values.full_name} autoComplete="name" maxLength={120} required />
        </label>
        <HandleField initial={values.handle ?? ""} name={values.full_name} />
      </div>
      {full && (
        <div className="grid2">
          <label className="field">
            <span>Name in greetings</span>
            <input name="preferred_name" defaultValue={values.preferred_name} maxLength={40} placeholder="Optional" />
          </label>
          <label className="field">
            <span>Pronouns</span>
            <input name="pronouns" defaultValue={values.pronouns} maxLength={40} placeholder="Optional" />
          </label>
        </div>
      )}
      <div className="grid2">
        <label className="field">
          <span>What you do</span>
          <input name="headline" defaultValue={values.headline} maxLength={80} placeholder="Architect, founder…" />
        </label>
        <label className="field">
          <span>Company or studio</span>
          <input name="company" defaultValue={values.company} maxLength={80} placeholder="Optional" />
        </label>
      </div>
      <div className="grid2">
        <label className="field">
          <span>City</span>
          <input name="city" defaultValue={values.city} maxLength={80} autoComplete="address-level2" />
        </label>
        <label className="field">
          <span>Country</span>
          <input name="country" defaultValue={values.country} maxLength={80} autoComplete="country-name" />
        </label>
      </div>
      <label className="field">
        <span>Industry</span>
        <select name="industry" defaultValue={values.industry}>
          <option value="">Choose one</option>
          {industries.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Currently</span>
        <textarea name="currently" defaultValue={values.currently} maxLength={400} placeholder="What you're working on now" />
      </label>
      {full && (
        <label className="field">
          <span>About you</span>
          <textarea name="bio" defaultValue={values.bio} maxLength={600} placeholder="A few lines" />
        </label>
      )}
      {communities.map(([key, label, list]) => (
        <fieldset className="field" key={key}>
          <legend>{label}</legend>
          <Chips name="communities" options={list} selected={values.communities} />
        </fieldset>
      ))}
      <fieldset className="field">
        <legend>Interests</legend>
        <Chips name="interests" options={interests.map((i) => [i, i] as const)} selected={values.interests} />
      </fieldset>
      <fieldset className="field">
        <legend>Open to</legend>
        <Chips name="open_to" options={Object.entries(openTo)} selected={values.open_to} />
      </fieldset>
    </>
  );
}
