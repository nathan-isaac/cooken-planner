import { press } from "./press.ts";
import { expect, test, type Browser, type Page } from "@playwright/test";

/** A day or a meal shared by link: opened in a fresh browser, loaded, the same grams. */

test.beforeEach(async ({ page }) => {
  // Demo data only: an empty browser store, the planner makes the day.
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cooken Planner" })).toBeVisible();
});

/** A meal's amounts as shown: grams fields and whole-count steppers, in row order. */
const amounts = (page: Page, slot: string) =>
  page
    .locator(`[id^="meal-${slot}-g-"]`)
    .evaluateAll((els) =>
      els.map((e) => (e instanceof HTMLInputElement ? e.value : e.getAttribute("aria-label"))),
    );

/** The link the share dialog makes. */
async function linkFrom(page: Page, button: string) {
  await press(page.getByRole("button", { name: button }).first());
  const field = page.getByRole("dialog").getByLabel("Link");
  await expect(field).toHaveValue(/^http.*#v1\./);
  const url = await field.inputValue();
  await press(page.getByRole("dialog").getByRole("button", { name: "Close" }));
  return url;
}

/** A browser with nothing saved, the same screen size. */
async function fresh(browser: Browser, page: Page) {
  const context = await browser.newContext({ viewport: page.viewportSize() });
  return context.newPage();
}

test("shares the whole day, locks and all, into a fresh browser", async ({ page, browser }) => {
  const label = (await page.locator('[id="meal-lunch-g-1"]').getAttribute("aria-label"))!;
  const name = label.replace(/ grams$/, "");
  await press(page.getByRole("button", { name: `Lock ${name} amount` }));
  const url = await linkFrom(page, "Share day");
  const breakfast = await amounts(page, "breakfast");
  const lunch = await amounts(page, "lunch");

  const other = await fresh(browser, page);
  await other.goto(url);
  const banner = other.getByRole("region", { name: "Shared plan" });
  await expect(banner.getByRole("heading", { name: /^Shared day:/ })).toBeVisible();
  // Nothing changes before loading.
  await press(banner.getByRole("button", { name: "Load this day" }));
  await expect(banner).toHaveCount(0);
  expect(await amounts(other, "breakfast")).toEqual(breakfast);
  expect(await amounts(other, "lunch")).toEqual(lunch);
  await expect(other.getByRole("button", { name: `Unlock ${name} amount` })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(other.url()).not.toContain("#");
  await other.reload();
  expect(await amounts(other, "lunch")).toEqual(lunch);
  await other.context().close();
});

test("says what a shared day misses before it is loaded", async ({ page, browser }) => {
  const grams = page.locator('[id="meal-lunch-g-0"]');
  await grams.fill("900");
  await grams.blur();
  const url = await linkFrom(page, "Share day");
  const other = await fresh(browser, page);
  await other.goto(url);
  const banner = other.getByRole("region", { name: "Shared plan" });
  await expect(
    banner.getByText(/As shared, it misses: .*\. Balance can fix most of it\./),
  ).toBeVisible();
  await other.context().close();
});

test("shares one meal, loaded into the slot the user picks", async ({ page, browser }) => {
  const url = await linkFrom(page, "Share this lunch");
  const lunch = await amounts(page, "lunch");

  const other = await fresh(browser, page);
  await other.goto(url);
  const banner = other.getByRole("region", { name: "Shared plan" });
  await expect(banner.getByRole("heading", { name: /^Shared meal:/ })).toBeVisible();
  await banner.getByLabel("Load as").selectOption("lunch");
  await press(banner.getByRole("button", { name: "Load this meal" }));
  expect(await amounts(other, "lunch")).toEqual(lunch);
  await other.context().close();
});

test("keeps notices off the share dialog, and the day alone on Ctrl+Z while it is open", async ({
  page,
}) => {
  const label = (await page.locator('[id="meal-lunch-g-0"]').getAttribute("aria-label"))!;
  const name = label.replace(/ grams$/, "");
  await press(page.getByRole("button", { name: `Lock ${name} amount` }));
  await expect(page.getByText("Balance keeps its grams")).toBeVisible();
  await press(page.getByRole("button", { name: "Share day" }));
  await expect(page.getByRole("dialog").getByLabel("Link")).toHaveValue(/#v1\./);
  // The notice from the lock does not sit over the dialog.
  await expect(page.getByText("Balance keeps its grams")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Meta+z");
  await press(page.getByRole("dialog").getByRole("button", { name: "Close" }));
  await expect(page.getByRole("button", { name: `Unlock ${name} amount` })).toBeVisible();
});

test("says so for a damaged link and keeps the day as it is", async ({ page }) => {
  const before = await amounts(page, "lunch");
  await page.goto("/#v1.AAAA");
  const banner = page.getByRole("region", { name: "Shared plan" });
  await expect(banner.getByText(/damaged|no shared plan/)).toBeVisible();
  await press(banner.getByRole("button", { name: "Dismiss" }));
  expect(await amounts(page, "lunch")).toEqual(before);
});
