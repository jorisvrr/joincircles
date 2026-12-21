"use client";
import { useEffect, useState, type ReactNode } from "react";
import { handleStatus } from "@/lib/actions/onboarding";
import {
  communities,
  handleAnswer,
  handleProblem,
  industries,
  interests,
  linkKinds,
  normaliseHandle,
  openTo,
  suggestHandle,
} from "@/lib/platform";
import type { Tables } from "@/lib/database.types";
import { PlaceFields } from "@/components/places";
import type { Place } from "@/lib/places";

export type Values = Tables<"profiles">;
type Part = { values: Values };

/** One labelled field; `hint` stays under it. */
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

/** The username with live availability. Until the member types one, it follows their name. */
export function HandleField({ initial, name }: { initial: string; name: string }) {
  const [typed, setTyped] = useState<string | null>(initial || null);
  const [answer, setAnswer] = useState<{ for: string; state: string; message?: string }>();
  const value = typed ?? suggestHandle(name);
  const handle = normaliseHandle(value);
  const problem = handle ? handleProblem(handle) : null;

  useEffect(() => {
    if (!handle || problem) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await handleStatus(handle).catch(() => ({ state: "unavailable", message: "Couldn't check just now." }));
      if (!stale) setAnswer({ for: handle, ...result });
    }, 350);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [handle, problem]);

  const shown = problem ? { state: "format", message: problem } : answer?.for === handle ? answer : undefined;
  const good = shown?.state === "available" || shown?.state === "yours";
  return (
    <label className="field">
      <span>Username</span>
      <span className="prefix">
        <b>@</b>
        <input
          name="handle"
          value={value}
          onChange={(e) => setTyped(e.target.value.replace(/^@/, ""))}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          maxLength={31}
          aria-invalid={shown && !good ? true : undefined}
          aria-describedby="handle-hint"
          required
        />
      </span>
      <small id="handle-hint" className={"hint" + (shown ? (good ? " good" : " bad") : "")} aria-live="polite">
        {shown ? (shown.message ?? handleAnswer[shown.state]) : "How members find and mention you."}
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

export function NameFields({ values }: Part) {
  const [first, setFirst] = useState(values.first_name);
  const [last, setLast] = useState(values.last_name);
  return (
    <>
      <div className="grid2">
        <Field label="First name">
          <input name="first_name" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={60} required />
        </Field>
        <Field label="Last name">
          <input name="last_name" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={60} required />
        </Field>
      </div>
      <HandleField initial={values.handle ?? ""} name={(first + " " + last).trim()} />
    </>
  );
}

/** City and country, exactly as in the application form. */
export function PlaceInput({ values }: Part) {
  const [place, setPlace] = useState<Place>({
    city: values.city,
    region: values.region,
    country: values.country,
    countryCode: values.country_code as Place["countryCode"],
  });
  return (
    <>
      <PlaceFields value={place} onChange={(change) => setPlace((now) => ({ ...now, ...change }))} />
      <input type="hidden" name="region" value={place.region} />
      <input type="hidden" name="country_code" value={place.countryCode} />
    </>
  );
}

export function WorkFields({ values }: Part) {
  return (
    <>
      <Field label="Profession">
        <input name="headline" defaultValue={values.headline} maxLength={80} placeholder="Architect, founder, photographer…" autoComplete="organization-title" required />
      </Field>
      <Field label="Industry">
        <select name="industry" defaultValue={values.industry}>
          <option value="">Choose one (optional)</option>
          {industries.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </Field>
      <Field label="Company or studio">
        <input name="company" defaultValue={values.company} maxLength={80} placeholder="Optional" autoComplete="organization" />
      </Field>
      <Field label="Current project">
        <textarea name="currently" defaultValue={values.currently} maxLength={400} placeholder="What you're working on now (optional)" />
      </Field>
    </>
  );
}

export function AboutFields({ values }: Part) {
  return (
    <>
      <Field label="Introduction">
        <textarea name="bio" defaultValue={values.bio} maxLength={600} placeholder="A few lines about you (optional)" />
      </Field>
      <Field label="What you're looking for">
        <textarea name="looking_for" defaultValue={values.looking_for} maxLength={400} placeholder="A co-founder, a studio to share, good conversation… (optional)" />
      </Field>
      <fieldset className="field">
        <legend>Open to</legend>
        <Chips name="open_to" options={Object.entries(openTo)} selected={values.open_to} />
      </fieldset>
    </>
  );
}

export function InterestFields({ values }: Part) {
  return (
    <>
      <Field label="Specialties" hint="Up to eight, separated by commas.">
        <input name="specialties" defaultValue={values.specialties.join(", ")} maxLength={330} placeholder="Brand identity, timber construction…" autoCapitalize="sentences" />
      </Field>
      <fieldset className="field">
        <legend>Interests</legend>
        <Chips name="interests" options={interests.map((i) => [i, i] as const)} selected={values.interests} />
      </fieldset>
      {communities.map(([key, label, list]) => (
        <fieldset className="field" key={key}>
          <legend>{label}</legend>
          <Chips name="communities" options={list} selected={values.communities} />
        </fieldset>
      ))}
    </>
  );
}

export function LinkFields({ values }: Part) {
  const links = new Map((values.links as { kind: string; url: string }[]).map((l) => [l.kind, l.url]));
  return (
    <>
      {Object.entries(linkKinds).map(([kind, label]) => (
        <Field key={kind} label={label}>
          <input
            name={"link_" + kind}
            inputMode="url"
            defaultValue={links.get(kind) ?? ""}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            placeholder={{ linkedin: "linkedin.com/in/…", instagram: "@username", website: "yourname.com", portfolio: "" }[kind]}
          />
        </Field>
      ))}
    </>
  );
}

/** Everything at once, for Edit profile. */
export function ProfileFields({ values }: Part) {
  return (
    <>
      <NameFields values={values} />
      <div className="grid2">
        <Field label="Name in greetings">
          <input name="preferred_name" defaultValue={values.preferred_name} maxLength={40} placeholder="Optional" />
        </Field>
        <Field label="Pronouns">
          <input name="pronouns" defaultValue={values.pronouns} maxLength={40} placeholder="Optional" />
        </Field>
      </div>
      <h2 className="title2">Where you live</h2>
      <PlaceInput values={values} />
      <h2 className="title2">Work</h2>
      <WorkFields values={values} />
      <h2 className="title2">About you</h2>
      <AboutFields values={values} />
      <h2 className="title2">Interests and communities</h2>
      <InterestFields values={values} />
      <h2 className="title2">Links</h2>
      <LinkFields values={values} />
    </>
  );
}
