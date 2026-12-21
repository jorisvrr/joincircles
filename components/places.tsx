"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { countries, type CountryCode } from "@/lib/countries";
import { fold } from "@/lib/fold.mjs";
import { countryCode } from "@/lib/application";
import { findCities, findCountries, searchable, type City, type Place } from "@/lib/places";
import { Chevron } from "./brand";

type Option = { key: string; label: ReactNode; note?: string; current?: boolean; pick: () => void };

/**
 * A text field with a list of suggestions. Focus stays in the field, so the phone keyboard never
 * jumps, and whatever was typed stays until something is chosen. Used by the two fields below.
 */
function Suggest({
  id,
  label,
  value,
  open,
  options,
  first,
  status,
  message,
  aside,
  invalid,
  describedBy,
  last,
  list: hasList,
  onType,
  onOpen,
  onClose,
  onEnter,
}: {
  id: string;
  label: string;
  value: string;
  open: boolean;
  options: Option[];
  /** Enter takes the first option without arrowing to it. */
  first: boolean;
  /** Read aloud by screen readers when the suggestions change. */
  status: string;
  /** Shown above the options: searching, nothing found or unavailable. */
  message?: string;
  /** Shown at the end of the field, such as the region of the chosen city. */
  aside?: string;
  invalid?: boolean;
  describedBy?: string;
  last?: boolean;
  /** Opens like a menu: everything is there before typing. */
  list?: boolean;
  onType: (text: string) => void;
  onOpen: () => void;
  onClose: () => void;
  onEnter: () => boolean;
}) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<{ at: number; from: string } | null>(null);
  const [room, setRoom] = useState(320);
  /* Arrowing belongs to one set of options; new options start over. */
  const set = options.map((o) => o.key).join();
  const current = options.findIndex((o) => o.current);
  const active = moved?.from === set ? moved.at : first && options.length ? 0 : -1;
  const shown = open && (options.length > 0 || !!message);

  /* Keep the list between the field and the keyboard. When that leaves too little, bring the field up. */
  useLayoutEffect(() => {
    if (!shown) return;
    const view = window.visualViewport;
    const measure = () => {
      const field = input.current!.getBoundingClientRect();
      const bottom = view ? view.offsetTop + view.height : innerHeight;
      setRoom(Math.max(148, Math.min(340, bottom - field.bottom - 14)));
    };
    const settle = () => {
      const field = box.current!.getBoundingClientRect();
      const top = (view?.offsetTop ?? 0) + 16;
      const height = view?.height ?? innerHeight;
      if (top - 16 + height - field.bottom < 260 && field.top > top + 1)
        window.scrollBy({ top: field.top - top, behavior: "instant" });
      measure();
    };
    settle();
    view?.addEventListener("resize", settle);
    view?.addEventListener("scroll", measure);
    addEventListener("scroll", measure, { passive: true });
    return () => {
      view?.removeEventListener("resize", settle);
      view?.removeEventListener("scroll", measure);
      removeEventListener("scroll", measure);
    };
  }, [shown]);
  /* Only the list scrolls, never the page. */
  useLayoutEffect(() => {
    const list = panel.current;
    if (!shown || !list) return;
    const at = active > 0 ? active : moved?.from === set ? active : current;
    const row = list.querySelectorAll<HTMLElement>("[role=option]")[at];
    if (!row) list.scrollTop = 0;
    else if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [shown, set, active, current]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return onOpen();
      if (!options.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      const start = active < 0 && current >= 0 ? current : active;
      const to = start < 0 ? (step > 0 ? 0 : options.length - 1) : (start + step + options.length) % options.length;
      setMoved({ at: to, from: set });
    } else if (e.key === "Escape" && shown) {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      if (shown && active >= 0) {
        e.preventDefault();
        options[active].pick();
      } else if (onEnter()) e.preventDefault();
    }
  }
  return (
    <div className="field suggest" ref={box}>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="suggest-input">
        <input
          ref={input}
          id={id}
          name={id}
          className="input"
          value={value}
          role="combobox"
          aria-expanded={shown}
          aria-controls={shown ? uid + "list" : undefined}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? uid + active : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={[aside && uid + "aside", describedBy].filter(Boolean).join(" ") || undefined}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          maxLength={100}
          enterKeyHint={last ? "go" : "next"}
          onChange={(e) => onType(e.target.value)}
          onClick={(e) => {
            if (!hasList || open) return;
            e.currentTarget.setSelectionRange(0, value.length);
            onOpen();
          }}
          onBlur={onClose}
          onKeyDown={onKeyDown}
        />
        {aside && (
          <span className="aside" id={uid + "aside"}>
            {aside}
          </span>
        )}
        {hasList && <Chevron />}
      </div>
      {shown && (
        /* Pressing inside the list must not take focus, or the keyboard would close mid-scroll. */
        <div className="suggest-panel" ref={panel} style={{ maxHeight: room }} onMouseDown={(e) => e.preventDefault()}>
          {message && <p className="suggest-message">{message}</p>}
          <ul role="listbox" id={uid + "list"} aria-label={label}>
            {options.map((o, i) => (
              <li
                key={o.key}
                id={uid + i}
                role="option"
                aria-selected={!!o.current}
                data-active={i === active || undefined}
                onClick={o.pick}
              >
                <span>{o.label}</span>
                {o.note && <small>{o.note}</small>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <span className="sr-only" role="status">
        {open ? status : ""}
      </span>
    </div>
  );
}

type Search = { query: string; country: string; cities: City[]; state: "found" | "error" };
/** Waits for a short pause in typing before it searches. */
function useCities(query: string, country: string, active: boolean) {
  const [result, setResult] = useState<Search | null>(null);
  const [slow, setSlow] = useState(false);
  const wanted = active && searchable(query);
  useEffect(() => {
    if (!wanted) return;
    let stale = false;
    setSlow(false);
    const search = setTimeout(() => {
      findCities(query, country).then(
        (cities) => !stale && setResult({ query, country, cities, state: "found" }),
        () => !stale && setResult({ query, country, cities: [], state: "error" }),
      );
    }, 90);
    const patience = setTimeout(() => !stale && setSlow(true), 450);
    return () => {
      stale = true;
      clearTimeout(search);
      clearTimeout(patience);
    };
  }, [wanted, query, country]);
  if (!wanted) return { cities: [] as City[], state: "idle" as const };
  const fresh = result?.query === query && result.country === country;
  if (fresh) return { cities: result.cities, state: result.state };
  if (slow) return { cities: [] as City[], state: "loading" as const };
  /* One letter more or less: the list stays put until the new one is there, instead of blinking. */
  const near = result && (query.startsWith(result.query) || result.query.startsWith(query));
  return { cities: near ? result.cities : [], state: "waiting" as const };
}

const coarse = () => matchMedia("(pointer: coarse)").matches;

/**
 * City and country. Choosing a city fills in its country; changing the country puts its cities first.
 * A city that isn't in the list is kept as typed. Used wherever someone says where they live.
 */
export function PlaceFields({
  value,
  onChange,
  invalid,
  describedBy,
  prefix = "",
}: {
  value: Place;
  onChange: (change: Partial<Place>) => void;
  /** The field the current error is about. */
  invalid?: string | null;
  describedBy?: string;
  /** Before the field ids, for a page that has more than one place. */
  prefix?: string;
}) {
  const [open, setOpen] = useState<"city" | "country" | null>(null);
  const [typed, setTyped] = useState(false);
  const code = value.countryCode as CountryCode | "";
  const { cities, state } = useCities(value.city, code, open === "city");
  const focus = (field: "city" | "country") => document.getElementById(prefix + field);
  /* After a choice on a phone the keyboard goes away, so the filled-in fields and Continue are visible. */
  const chosen = useRef(false);
  const settle = (field: "city" | "country") => {
    setOpen(null);
    /* Leaving the field normally completes what was typed. Here the choice was just made. */
    chosen.current = true;
    if (coarse()) focus(field)?.blur();
    chosen.current = false;
  };

  const known = cities.some((c) => fold(c.name) === fold(value.city) || (c.as && fold(c.as) === fold(value.city)));
  const cityOptions: Option[] = cities.map((c) => ({
    key: [c.name, c.region, c.code].join("|"),
    label: (
      <>
        <b>{c.name}</b>, {c.region && c.region + ", "}
        {countries[c.code]}
      </>
    ),
    note: c.as,
    current: c.name === value.city && c.region === value.region && c.code === code,
    pick: () => {
      onChange({ city: c.name, region: c.region, country: countries[c.code], countryCode: c.code });
      settle("city");
    },
  }));
  const own = value.city.trim();
  if (open === "city" && !known && state !== "idle" && state !== "waiting" && own)
    cityOptions.push({
      key: "own",
      label: <>Use “{own}”</>,
      pick: () => {
        onChange({ city: own, region: "" });
        setOpen(null);
        if (!code) focus("country")?.focus();
        else if (coarse()) focus("city")?.blur();
      },
    });
  const cityMessage = {
    idle: undefined,
    waiting: undefined,
    loading: "Looking for cities…",
    error: "Suggestions aren’t available right now. You can type your city yourself.",
    found: cities.length ? undefined : "This city isn’t in our list. You can keep it as you typed it.",
  }[state];

  const matches = open === "country" ? findCountries(typed ? value.country : "") : [];
  const countryOptions: Option[] = matches.map((c) => ({
    key: c,
    label: countries[c],
    current: c === code,
    pick: () => {
      choose(c);
      settle("country");
    },
  }));
  const choose = (to: CountryCode) =>
    /* The region belonged to a city in the other country. */
    onChange({ country: countries[to], countryCode: to, ...(to === code ? {} : { region: "" }) });

  return (
    <div className="places">
      <Suggest
        id={prefix + "city"}
        label="City"
        value={value.city}
        open={open === "city"}
        options={cityOptions}
        first={known}
        status={cityMessage ?? (cities.length ? `${cities.length} ${cities.length === 1 ? "suggestion" : "suggestions"}` : "")}
        message={cityMessage}
        aside={value.region}
        invalid={invalid === "city"}
        describedBy={invalid === "city" ? describedBy : undefined}
        onType={(city) => {
          onChange({ city, region: "" });
          setOpen("city");
        }}
        onOpen={() => setOpen("city")}
        onClose={() => setOpen((now) => (now === "city" ? null : now))}
        onEnter={() => {
          setOpen(null);
          if (code) return false;
          focus("country")?.focus();
          return true;
        }}
      />
      <Suggest
        id={prefix + "country"}
        label="Country"
        list
        last
        value={value.country}
        open={open === "country"}
        options={countryOptions}
        first={typed && !!value.country.trim()}
        status={matches.length ? `${matches.length} ${matches.length === 1 ? "country" : "countries"}` : "No country found"}
        message={matches.length ? undefined : "No country by that name."}
        invalid={invalid === "country"}
        describedBy={invalid === "country" ? describedBy : undefined}
        onType={(country) => {
          onChange({ country, countryCode: "" });
          setTyped(true);
          setOpen("country");
        }}
        onOpen={() => {
          setTyped(false);
          setOpen("country");
        }}
        onClose={() => {
          setOpen((now) => (now === "country" ? null : now));
          if (chosen.current || code || !value.country.trim()) return;
          /* Typed in full, in whatever language, or the only one left: no need to pick it as well. */
          const left = findCountries(value.country);
          const sure = countryCode(value.country) || (left.length === 1 ? left[0] : "");
          if (sure) choose(sure);
        }}
        onEnter={() => false}
      />
    </div>
  );
}
