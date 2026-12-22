import test, { before } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { countryCode, submission } from "../lib/application";
import { countries } from "../lib/countries";
import { fold, shard } from "../lib/fold.mjs";
import { findCities, findCountries, placeName, searchable } from "../lib/places";
import { example } from "./example";

before(() => {
  /* The files as the website serves them. */
  globalThis.fetch = (async (path: string) => {
    const file = await readFile("public" + path, "utf8").catch(() => null);
    return new Response(file ?? "", { status: file ? 200 : 404 });
  }) as typeof fetch;
});
const names = async (query: string, country = "") =>
  (await findCities(query, country)).map((c) => placeName({ city: c.name, region: c.region, country: countries[c.code] }));

test("cities are found in any spelling, largest first", async () => {
  for (const [typed, found] of [
    ["amsterdam", "Amsterdam, Netherlands"],
    ["Den Haag", "The Hague, Netherlands"],
    ["s-hertog", "'s-Hertogenbosch, Netherlands"],
    ["sao paulo", "São Paulo, Brazil"],
    ["SÃO PAULO", "São Paulo, Brazil"],
    ["München", "Munich, Germany"],
    ["Muenchen", "Munich, Germany"],
    ["Keulen", "Köln, Germany"],
    ["zurich", "Zürich, Switzerland"],
    ["łódź", "Łódź, Poland"],
    ["lodz", "Łódź, Poland"],
    ["東京", "Tokyo, Japan"],
    ["Москва", "Moscow, Russia"],
    ["القاهرة", "Cairo, Egypt"],
    ["서울", "Seoul, South Korea"],
    ["Αθήνα", "Athens, Greece"],
    ["new york", "New York City, United States"],
    ["paris", "Paris, France"],
    ["st. petersb", "Saint Petersburg, Russia"],
  ])
    assert.equal((await names(typed))[0], found, typed);
  assert.deepEqual(await names("zzqqxx"), []);
  assert.deepEqual(await names("qx"), []);
});
test("cities with the same name are told apart, and the chosen country comes first", async () => {
  const springfield = await names("Springfield", "US");
  assert.equal(new Set(springfield).size, springfield.length);
  assert.ok(springfield.includes("Springfield, Illinois, United States"));
  assert.ok(springfield.includes("Springfield, Missouri, United States"));
  assert.match((await names("London"))[0], /United Kingdom$/);
  assert.match((await names("London", "CA"))[0], /Canada$/);
  assert.match((await names("Paris", "US"))[0], /United States$/);
  assert.ok((await names("Paris", "US")).includes("Paris, France"));
  assert.match((await names("paris, tex"))[0], /Texas, United States$/);
});
test("a search starts when it can say something", () => {
  for (const no of ["", " ", "a", "-", "1"]) assert.equal(searchable(no), false, no);
  for (const yes of ["am", "東", "'s-h"]) assert.equal(searchable(yes), true, yes);
});
test("the city files are complete, small and only use countries we know", async () => {
  const folder = "public/places/1/";
  for (const file of await readdir(folder)) {
    const text = await readFile(folder + file, "utf8");
    assert.ok(text.length < 200_000, file);
    for (const [name, code, , ...also] of JSON.parse(text)) {
      assert.ok(code in countries, `${file} ${name} ${code}`);
      assert.ok([name, ...also].some((n) => shard(fold(n)) + ".json" === file), `${file} ${name}`);
      assert.ok(name.length <= 100);
    }
  }
});
test("countries are found by name, in other languages and by code", () => {
  assert.equal(Object.keys(countries).length, 250);
  assert.equal(findCountries("").length, 250);
  for (const [typed, code] of [
    ["neth", "NL"], ["Nederland", "NL"], ["Holland", "NL"], ["Deutschland", "DE"], ["Duitsland", "DE"], ["USA", "US"], ["uk", "GB"],
    ["日本", "JP"], ["turkiye", "TR"], ["turkey", "TR"], ["cote d'ivoire", "CI"], ["emirates", "AE"], ["Curaçao", "CW"], ["kosovo", "XK"], ["Éire", "IE"],
  ])
    assert.equal(findCountries(typed)[0], code, typed);
  assert.deepEqual(findCountries("Narnia"), []);
});
test("the country code and name always agree, and older forms still arrive", () => {
  const send = (patch: object) => {
    const data = example();
    const answers: Record<string, unknown> = { ...data.answers, ...patch };
    for (const key in answers) if (answers[key] === undefined) delete answers[key];
    return submission.safeParse({ ...data, answers });
  };
  assert.equal(send({ country: "Anything", countryCode: "BE" }).data?.answers.country, "Belgium");
  const old = send({ country: "the netherlands", region: undefined, countryCode: undefined }).data?.answers;
  assert.deepEqual([old?.country, old?.countryCode, old?.region], ["Netherlands", "NL", ""]);
  const unknown = send({ country: "Somewhere", countryCode: undefined }).data?.answers;
  assert.deepEqual([unknown?.country, unknown?.countryCode], ["Somewhere", ""]);
  assert.equal(send({ countryCode: "ZZ" }).success, false);
  assert.equal(send({ region: "a".repeat(101) }).success, false);
  assert.equal(countryCode("cote d’ivoire"), "CI");
});
