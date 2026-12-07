import { press } from "./press.ts";
import { expect, test, type Page } from "@playwright/test";

/** An ingredient's amount locked: Balance leaves it, a reload keeps it, New day clears it. */

test.beforeEach(async ({ page }) => {
  // Demo data only: an empty browser store, the planner makes the day.
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cooken Planner" })).toBeVisible();
});

/** The lunch's first row: its grams field and its name. */
async function firstLunchRow(page: Page) {
  const grams = page.locator('[id="meal-lunch-g-0"]');
  const label = (await grams.getAttribute("aria-label"))!;
  return { grams, name: label.replace(/ grams$/, "") };
}

test("keeps a locked ingredient's grams through Balance and a reload; New day unlocks it", async ({
  page,
}) => {
  const { grams, name } = await firstLunchRow(page);
  // A hand edit Balance would undo, then the lock.
  const value = String(Number(await grams.inputValue()) + 37);
  await grams.fill(value);
  await grams.blur();
  const lock = page.getByRole("button", { name: `Lock ${name} amount` });
  await press(lock);
  const unlock = page.getByRole("button", { name: `Unlock ${name} amount` });
  await expect(unlock).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: `Swap ${name}` })).toBeDisabled();
  await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeDisabled();

  await press(page.getByRole("button", { name: "Balance the day" }));
  await expect(grams).toHaveValue(value);

  await page.reload();
  await expect(page.locator('[id="meal-lunch-g-0"]')).toHaveValue(value);
  await expect(page.getByRole("button", { name: `Unlock ${name} amount` })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await press(page.getByRole("button", { name: "New day" }));
  await expect(page.locator('button[aria-pressed="true"][aria-label$=" amount"]')).toHaveCount(0);
});
