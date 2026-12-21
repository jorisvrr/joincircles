// Builds the city suggestions in public/places from GeoNames (geonames.org, CC BY 4.0).
//   1. Download cities5000.zip, alternateNamesV2.zip, admin1CodesASCII.txt and countryInfo.txt from
//      https://download.geonames.org/export/dump/ into one folder and unzip them.
//   2. node scripts/places.mjs <that folder> public/places/<version>
// Use a new version number when the data changes, and set it in lib/places.ts: browsers keep these files for a year.
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fold, shard } from "../lib/fold.mjs";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("Use: node scripts/places.mjs <GeoNames folder> <output folder>");
const table = (file) => readFileSync(`${from}/${file}`, "utf8").split("\n").filter((l) => l && l[0] !== "#").map((l) => l.split("\t"));

const regions = new Map(table("admin1CodesASCII.txt").map(([code, name]) => [code, name]));
const spoken = new Map(table("countryInfo.txt").map((c) => [c[0], (c[15] ?? "").split(",").map((l) => l.split("-")[0])]));
/* City districts, abandoned and historical places aren't an answer to “Where are you based?”. */
const skip = new Set(["PPLX", "PPLQ", "PPLH", "PPLW", "PPLCH"]);
const cities = new Map();
for (const c of table("cities5000.txt"))
  if (!skip.has(c[7]) && c[8]) cities.set(c[0], { name: c[1], country: c[8], region: regions.get(`${c[8]}.${c[10]}`) ?? "", people: Number(c[14]), also: new Map() });

/* Other spellings: in widely used languages and the country's own; for large cities in every language. */
const common = new Set(["en", "nl", "de", "fr", "es", "it", "pt"]);
for await (const line of createInterface({ input: createReadStream(`${from}/alternateNamesV2.txt`) })) {
  const [, id, language, name, preferred, , colloquial, historic] = line.split("\t");
  const city = cities.get(id);
  if (!city || !/^[a-z]{2}$/.test(language) || colloquial === "1" || historic === "1") continue;
  if (city.people < 200_000 && !common.has(language) && !spoken.get(city.country)?.includes(language)) continue;
  const key = fold(name);
  if (key.length < 2 || key === fold(city.name) || name.length > 60) continue;
  if (!city.also.has(key)) city.also.set(key, name);
}

/* The largest first, so suggestions need no further ranking. One entry per name, country and region. */
const seen = new Set();
const list = [...cities.values()].sort((a, b) => b.people - a.people).filter((c) => {
  const key = [fold(c.name), c.country, c.region].join();
  return !seen.has(key) && seen.add(key);
});
const same = new Map();
for (const c of list) { const key = fold(c.name) + c.country; same.set(key, (same.get(key) ?? 0) + 1); }

const shards = new Map();
for (const c of list) {
  /* The region is only there where the same country has another city by this name. */
  const region = same.get(fold(c.name) + c.country) > 1 ? c.region : "";
  const places = new Map([[shard(fold(c.name)), []]]);
  for (const [key, name] of c.also) {
    if (key.startsWith(fold(c.name))) continue;
    const at = shard(key);
    if (!places.has(at)) places.set(at, []);
    places.get(at).push(name);
  }
  for (const [at, also] of places) {
    if (!shards.has(at)) shards.set(at, []);
    shards.get(at).push(also.length ? [c.name, c.country, region, ...also] : region ? [c.name, c.country, region] : [c.name, c.country]);
  }
}
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const [at, rows] of shards) writeFileSync(`${to}/${at}.json`, "[" + rows.map((r) => JSON.stringify(r)).join(",\n") + "]\n");
console.log(`${list.length} cities in ${shards.size} files`);
