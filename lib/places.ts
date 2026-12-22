import { alsoKnownAs, codes, countries, type CountryCode } from "./countries";
import { fold, shard } from "./fold.mjs";

/**
 * City and country search. Both run on this site alone: the countries are part of the page, and the
 * cities are small static files made from GeoNames by scripts/places.mjs. Only the first two letters
 * of what someone types are ever requested, as a file name. No location permission, no outside service.
 */
const files = "/places/1/"; // a new folder for new data: browsers keep these for a year

/** What is stored: a city, its region where the name alone is ambiguous, and a country with its ISO code. */
export type Place = { city: string; region: string; country: string; countryCode: string };
export type City = { name: string; region: string; code: CountryCode; as?: string };

type Row = { name: string; region: string; code: CountryCode; names: string[]; keys: string[] };
const loaded = new Map<string, Promise<Row[]>>();
function load(at: string) {
  const known = loaded.get(at);
  if (known) return known;
  const rows = fetch(files + at + ".json", { signal: AbortSignal.timeout(8000) }).then(async (response) => {
    if (response.status === 404) return []; // no city starts like this
    if (!response.ok) throw new Error("places " + response.status);
    const list = (await response.json()) as [string, CountryCode, string?, ...string[]][];
    return list.map(([name, code, region = "", ...also]) => {
      const names = [name, ...also];
      return { name, region, code, names, keys: names.map(fold) };
    });
  });
  loaded.set(at, rows);
  /* A failure isn't remembered, so the next letter tries again. */
  rows.catch(() => loaded.delete(at));
  return rows;
}

const split = (query: string) => {
  const [city, ...rest] = query.split(",");
  return { key: fold(city), rest: fold(rest.join("")) };
};
/** Two letters, or one character in a script where that already says a lot, such as 東. */
export function searchable(query: string) {
  const { key } = split(query);
  return key.length > 1 || /^[^a-z0-9]/.test(key);
}
/**
 * Cities starting with the query in any spelling: the chosen country first, then exact names, then
 * the largest. “Paris, tex” narrows by region or country.
 */
export async function findCities(query: string, country = "", limit = 8): Promise<City[]> {
  const { key, rest } = split(query);
  const found: { rank: number; city: City }[] = [];
  for (const { name, region, code, names, keys } of await load(shard(key))) {
    const at = keys.findIndex((k) => k.startsWith(key));
    if (at < 0) continue;
    if (rest && !fold(region).startsWith(rest) && !fold(countries[code]).startsWith(rest) && code.toLowerCase() !== rest) continue;
    const exact = keys.includes(key);
    found.push({
      rank: (code === country ? 0 : 2) + (exact ? 0 : 1),
      city: { name, region, code, as: at ? names[exact ? keys.indexOf(key) : at] : undefined },
    });
  }
  /* The files list the largest first, and sorting keeps that order within a rank. */
  return found.sort((a, b) => a.rank - b.rank).slice(0, limit).map((f) => f.city);
}
/** “Springfield, Illinois, United States”, or without a region where none is needed. */
export const placeName = (place: { city: string; region?: string | null; country: string }) =>
  [place.city, place.region, place.country].filter(Boolean).join(", ");

/* Country names in the visitor's languages, a few common ones, and each country's own. Browsers have
   these built in, so nothing is downloaded. Worked out once, when someone first searches. */
let spellings: Map<CountryCode, string[]> | undefined;
function countrySpellings() {
  if (spellings) return spellings;
  const named = (language: string) => {
    try {
      return new Intl.DisplayNames([language], { type: "region", fallback: "none" });
    } catch {
      return undefined;
    }
  };
  const cache = new Map<string, Intl.DisplayNames | undefined>();
  const names = (language: string) => {
    if (!cache.has(language)) cache.set(language, named(language));
    return cache.get(language);
  };
  const common = ["en", "nl", "de", "fr", "es", "it", "pt", ...(typeof navigator === "undefined" ? [] : navigator.languages)];
  spellings = new Map(
    codes.map((code) => {
      const own = new Intl.Locale("und-" + code).maximize().language;
      const list = [...new Set([...common, own])].map((language) => names(language)?.of(code) ?? "");
      return [code, [...new Set([...(alsoKnownAs[code] ?? []), ...list].map(fold))].filter(Boolean)];
    }),
  );
  return spellings;
}
/** Countries matching what was typed, in any of those spellings or by code. Everything when empty. */
export function findCountries(query: string): CountryCode[] {
  const key = fold(query);
  if (!key) return codes;
  const other = countrySpellings();
  const rank = (code: CountryCode) => {
    const name = countries[code];
    if (fold(name) === key || code.toLowerCase() === key || other.get(code)!.includes(key)) return 0;
    if (fold(name).startsWith(key)) return 1;
    if (name.split(/[\s-]+/).some((word) => fold(word).startsWith(key))) return 2;
    return other.get(code)!.some((name) => name.startsWith(key)) ? 3 : 9;
  };
  return codes
    .map((code) => ({ code, rank: rank(code) }))
    .filter((c) => c.rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .map((c) => c.code);
}
