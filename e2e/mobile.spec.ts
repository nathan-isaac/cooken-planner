import { press } from "./press.ts";
import { expect, test, type Page } from "@playwright/test";

/**
 * The planner on a phone or tablet: nothing wider than the screen, every control big enough to
 * tap (44 px), inputs at 16 px or more (iOS zooms into smaller ones), grams on a number keypad.
 */
async function audit(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const shown = (e: Element) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const name = (e: Element) =>
      (e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || e.tagName)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 40);
    const controls = [
      ...document.querySelectorAll(
        "button, a[href], input, select, textarea, [role=button], [role=option], summary",
      ),
    ].filter(shown);
    return {
      overflow: document.documentElement.scrollWidth - vw,
      wide: [...document.querySelectorAll("body *")]
        .filter(shown)
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.right > vw + 1 || r.left < -1;
        })
        .map(name)
        .slice(0, 5),
      small: controls
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ e, r }) => `${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`),
      tiny: controls
        .filter((e) => e.matches("input, select, textarea"))
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16)
        .map((e) => `${name(e)} ${getComputedStyle(e).fontSize}`),
      // A row exposes as many cells as its table has column headers (screen readers pair them).
      cells: [...document.querySelectorAll("table")].flatMap((table) => {
        const exposed = (row: Element) =>
          [...row.children].filter((c) => getComputedStyle(c).display !== "none").length;
        const head = table.querySelector("thead tr");
        const columns = head ? exposed(head) : 0;
        return [...table.querySelectorAll("tbody tr, tfoot tr")]
          .filter((row) => !row.querySelector("[colspan]"))
          .filter((row) => exposed(row) !== columns)
          .map((row) => `${name(row)}: ${exposed(row)} cells, ${columns} headers`);
      }),
      keypad: [...document.querySelectorAll<HTMLInputElement>("input[type=number]")]
        .filter(shown)
        .filter((e) => e.inputMode !== "numeric" && e.inputMode !== "decimal")
        .map(name),
    };
  });
}

async function expectFits(page: Page) {
  const a = await audit(page);
  expect(a.overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
  expect(a.wide, "wider than the screen").toEqual([]);
  expect(a.small, "smaller than 44 px to tap").toEqual([]);
  expect(a.tiny, "under 16 px (iOS zooms in)").toEqual([]);
  expect(a.keypad, "no number keypad").toEqual([]);
  expect(a.cells, "cells not under their headers").toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Demo data only: start from an empty browser store, the planner makes the day.
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cooken Planner" })).toBeVisible();
});

test("lets the browser fit the page around notches and the keyboard", async ({ page }) => {
  const viewport = await page.locator("meta[name=viewport]").getAttribute("content");
  expect(viewport).toContain("width=device-width");
  expect(viewport).toContain("viewport-fit=cover");
  expect(viewport).toContain("interactive-widget=resizes-content");
});

test("fits the day as it opens", async ({ page }) => {
  await expectFits(page);
});

test("fits a meal with whole eggs, an added tortilla and the ingredient search open", async ({
  page,
}) => {
  await page.getByLabel("Breakfast meal").selectOption({ label: "Scrambled eggs" });
  await expect(page.getByRole("group", { name: /Egg, whole/ })).toBeVisible();
  const add = page.getByRole("combobox", { name: "Add an ingredient to lunch" });
  await add.fill("tortilla");
  const option = page.getByRole("listbox").getByRole("option").first();
  await expect(option).toBeVisible();
  await expectFits(page);
  await press(option);
  await expect(page.getByRole("group", { name: /Tortilla/ })).toBeVisible();
  await expectFits(page);
});

test("fits an unrealistic hand edit with what to change", async ({ page }) => {
  const grams = page.getByRole("spinbutton").first();
  await grams.fill("900");
  await grams.blur();
  await expect(page.getByText("Not a realistic meal as it is").first()).toBeVisible();
  await expectFits(page);
});

test("fits a row's swap picker", async ({ page }) => {
  await press(page.getByRole("button", { name: /^Swap .+/ }).first());
  await expect(page.getByRole("listbox")).toBeVisible();
  await expectFits(page);
});

test("fits the AI paste dialog, its box in view to type into", async ({ page }) => {
  await press(page.getByRole("button", { name: "Paste answer" }).first());
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expectFits(page);
  const box = await dialog.boundingBox();
  const view = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(view.width);
  // Near the top, so the keyboard (lower half) does not cover the text box.
  const text = await dialog.getByRole("textbox").boundingBox();
  expect(text!.y).toBeLessThan(view.height / 2);
});
