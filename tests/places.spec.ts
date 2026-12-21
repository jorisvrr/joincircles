import { test, expect, type Page } from "@playwright/test";
import { capture, check, fixture, reset } from "./shared";
import { example } from "./example";

test.beforeEach(reset);
const city = (page: Page) => page.locator("#city");
const country = (page: Page) => page.locator("#country");
const option = (page: Page, name: string | RegExp) => page.getByRole("option", { name });
const next = (page: Page) => page.locator(".form-actions .button-primary").click();
const heading = (page: Page) => page.locator("#question");
async function start(page: Page) {
  await page.goto("/apply");
  await page.getByRole("button", { name: "Begin application" }).click();
  await page.locator("#fullName").fill("River Example");
  await next(page);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(heading(page)).toHaveText("Where are you based?");
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

test("choosing a city fills in its country, in any script", async ({ page }, info) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/places/")) asked.push(new URL(r.url()).pathname);
  });
  await start(page);
  await check(page);
  const before = await page.locator(".form-actions").boundingBox();
  await city(page).pressSequentially("Den H", { delay: 30 });
  await expect(option(page, "The Hague, Netherlands")).toBeVisible();
  await expect(city(page)).toHaveAttribute("aria-expanded", "true");
  await check(page);
  await capture(page, info.project.name + "-city");
  expect(await wide(page)).toBe(false);
  /* The list floats: nothing underneath moves. */
  const during = await page.locator(".form-actions").boundingBox();
  const shifted = await page.evaluate(() => scrollY);
  expect(during!.y + shifted).toBeCloseTo(before!.y, 0);
  for (const row of await page.getByRole("option").all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await option(page, "The Hague, Netherlands").click();
  await expect(city(page)).toHaveValue("The Hague");
  await expect(country(page)).toHaveValue("Netherlands");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await city(page).fill("東京");
  await option(page, /^Tokyo, Japan/).click();
  await expect(country(page)).toHaveValue("Japan");
  /* Only ever the start of a name, once, from this site. */
  expect(asked).toHaveLength(new Set(asked).size);
  expect(asked.every((path) => /^\/places\/1\/(..|u\d+)\.json$/.test(path)), asked.join()).toBe(true);
  await next(page);
  await expect(heading(page)).toHaveText("What best describes you?");
});

test("cities with the same name, and changing the country by hand", async ({ page }, info) => {
  await start(page);
  await city(page).fill("Springfield");
  await option(page, "Springfield, Illinois, United States").click();
  await expect(city(page)).toHaveValue("Springfield");
  await expect(page.locator(".aside")).toHaveText("Illinois");
  await expect(country(page)).toHaveValue("United States");
  await capture(page, info.project.name + "-region");
  /* Another country: the region no longer applies, and its cities come first. */
  await country(page).click();
  await expect(page.getByRole("option")).toHaveCount(250);
  await expect(option(page, "United States").first()).toBeInViewport();
  await country(page).fill("kanad");
  await country(page).fill("cana");
  await capture(page, info.project.name + "-country");
  await check(page);
  await option(page, "Canada").click();
  await expect(country(page)).toHaveValue("Canada");
  await expect(page.locator(".aside")).toHaveCount(0);
  await city(page).fill("London");
  await expect(page.getByRole("option").first()).toHaveText("London, Canada");
  await expect(option(page, "London, United Kingdom")).toBeVisible();
  await option(page, "London, United Kingdom").click();
  await expect(country(page)).toHaveValue("United Kingdom");
});

test("a city that isn't in the list, and a country that isn't one", async ({ page }) => {
  await start(page);
  await city(page).fill("Zzyzx Hamlet");
  await expect(page.getByText("This city isn’t in our list.").first()).toBeVisible();
  await option(page, "Use “Zzyzx Hamlet”").click();
  await expect(country(page)).toBeFocused();
  await country(page).fill("Narnia");
  await expect(page.locator(".suggest-message")).toHaveText("No country by that name.");
  await page.locator("#question").click();
  await next(page);
  await expect(page.locator("#error")).toHaveText("Choose a country from the list.");
  await expect(country(page)).toHaveAttribute("aria-invalid", "true");
  await check(page);
  /* Written in full, in another language, is enough. */
  await country(page).fill("Nederland");
  await country(page).blur();
  await expect(country(page)).toHaveValue("Netherlands");
  await next(page);
  await expect(heading(page)).toHaveText("What best describes you?");
  await page.goBack();
  await expect(city(page)).toHaveValue("Zzyzx Hamlet");
});

test("without the city files, typing still works", async ({ page }) => {
  await page.route("**/places/**", (route) => route.abort());
  await start(page);
  await city(page).fill("Delft");
  await expect(page.locator(".suggest-message")).toHaveText(
    "Suggestions aren’t available right now. You can type your city yourself.",
  );
  /* It comes back by itself. */
  await page.unroute("**/places/**");
  await city(page).fill("Delf");
  await expect(option(page, "Delft, Netherlands")).toBeVisible();
  await page.route("**/places/**", (route) => route.abort());
  await city(page).fill("Utrecht");
  await option(page, "Use “Utrecht”").click();
  await country(page).fill("nether");
  await option(page, "Netherlands").first().click();
  await next(page);
  await expect(heading(page)).toHaveText("What best describes you?");
});

test("a slow search says so and never blocks", async ({ page }) => {
  await page.route("**/places/**", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await start(page);
  await city(page).fill("Rotterdam");
  await expect(page.locator(".suggest-message")).toHaveText("Looking for cities…");
  await expect(option(page, "Rotterdam, Netherlands")).toBeVisible();
  await expect(page.locator(".suggest-message")).toHaveCount(0);
});

test("keyboard only", async ({ page }, info) => {
  test.skip(info.project.name !== "chrome", "a desktop matter");
  await start(page);
  await expect(city(page)).toBeFocused();
  await page.keyboard.type("Pari");
  await expect(option(page, "Paris, France")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  const active = await city(page).getAttribute("aria-activedescendant");
  await expect(page.locator(`[id="${active}"]`)).toHaveText(/^Paris, France/);
  await page.keyboard.press("Enter");
  await expect(country(page)).toHaveValue("France");
  await expect(city(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(country(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option")).toHaveCount(250);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(heading(page)).toHaveText("Where are you based?");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("belg");
  await page.keyboard.press("Enter");
  await expect(country(page)).toHaveValue("Belgium");
  await page.keyboard.press("Enter");
  await expect(heading(page)).toHaveText("What best describes you?");
});

test("the list stays above the phone keyboard", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "a phone matter");
  await start(page);
  await city(page).click();
  /* What is left of the screen once an iPhone shows its keyboard. */
  await page.setViewportSize({ width: 390, height: 430 });
  await city(page).fill("San");
  await expect(page.getByRole("option").first()).toBeVisible();
  const field = (await city(page).boundingBox())!;
  const list = (await page.locator(".suggest-panel").boundingBox())!;
  expect(field.y).toBeGreaterThanOrEqual(0);
  expect(list.y + list.height).toBeLessThanOrEqual(430);
  expect(list.height).toBeGreaterThan(200);
  expect(await page.evaluate(() => [visualViewport!.scale, document.documentElement.scrollWidth <= innerWidth])).toEqual([1, true]);
  expect(await city(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  /* The list scrolls by itself, the page stays, and the field keeps focus. */
  const page0 = await page.evaluate(() => scrollY);
  await page.locator(".suggest-panel").evaluate((el) => el.scrollBy(0, 150));
  expect(await page.evaluate(() => scrollY)).toBe(page0);
  await expect(city(page)).toBeFocused();
  await page.getByRole("option").nth(4).click();
  await expect(country(page)).not.toHaveValue("");
  await expect(city(page)).not.toBeFocused();
});

test("codes are stored, and forms and records from before still work", async ({ page, request, baseURL }) => {
  const send = (patch: object) => {
    const data = example();
    const answers: Record<string, unknown> = { ...data.answers, ...patch };
    return request.post("/api/applications", {
      headers: { origin: baseURL!, "content-type": "application/json" },
      data: { ...data, answers },
    });
  };
  expect((await send({ city: "Portland", region: "Maine", country: "x", countryCode: "US", email: "a@example.invalid" })).status()).toBe(200);
  expect((await send({ region: undefined, countryCode: undefined, country: "Holland", email: "b@example.invalid" })).status()).toBe(200);
  expect((await send({ region: undefined, countryCode: undefined, country: "Elsewhere", email: "c@example.invalid" })).status()).toBe(200);
  expect(fixture(`select city,region,country,"countryCode" from intake.applications order by email`).split("\n")).toEqual([
    "Portland|Maine|United States|US",
    "Delft||Netherlands|NL",
    "Elsewhere".replace(/^/, "Delft||") + "|",
  ]);
  expect((await send({ countryCode: "QQ", email: "d@example.invalid" })).status()).toBe(400);
  /* A draft from the form as it was. */
  await start(page);
  await city(page).fill("Delft");
  await country(page).fill("Netherlands");
  await country(page).blur();
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith("circles-"))!;
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    delete draft.answers.region;
    delete draft.answers.countryCode;
    sessionStorage.setItem(key, JSON.stringify(draft));
    window.addEventListener("pagehide", () => sessionStorage.setItem(key, JSON.stringify(draft)));
  });
  await page.reload();
  await expect(city(page)).toHaveValue("Delft");
  await next(page);
  await expect(heading(page)).toHaveText("What best describes you?");
});
