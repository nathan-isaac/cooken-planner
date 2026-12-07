import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_DAY,
  generateDay,
  linkMeal,
  mealIn,
  MEALS,
  openShared,
  readAnswer,
  buildPrompt,
  setItems,
  setLocked,
  shareDay,
  shareMeal,
  TABLE,
  withSharedMeal,
  type Day,
} from "./index.ts";

/** A link payload as the format defines it: `v<version>.` and base64url of deflate-raw JSON. */
async function link(json: unknown, version = 1, raw?: string) {
  const text = raw ?? JSON.stringify(json);
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  void writer.write(new TextEncoder().encode(text));
  void writer.close();
  const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return `v${version}.${btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}
const open = (fragment: string) => openShared(fragment, MEALS, TABLE);
const rows = (day: Day, slot: "breakfast" | "lunch" | "extra") =>
  mealIn(day, slot)!.items.map((p) => [p.ingredient, p.grams, p.locked === true]);

const generated = generateDay(EMPTY_DAY, MEALS, TABLE);
/** A day with a locked row, a locked meal and the breakfast eaten twice. */
const day = linkMeal(
  setLocked(
    setItems(
      generated,
      "lunch",
      mealIn(generated, "lunch")!.items.map((p, i) => (i === 1 ? { ...p, locked: true } : p)),
    ),
    "breakfast",
    true,
  ),
  "extra",
  "breakfast",
);

describe("a shared link (2026-12-06)", () => {
  it("brings back a whole day: meals, grams, row and meal locks, copies", async () => {
    const fragment = await shareDay(day);
    expect(fragment).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    const shared = await open(`#${fragment}`);
    if (!shared.ok || shared.kind !== "day") throw new Error(JSON.stringify(shared));
    expect(shared.dropped).toEqual([]);
    for (const slot of ["breakfast", "lunch"] as const) {
      expect(rows(shared.day, slot), slot).toEqual(rows(day, slot));
      expect(mealIn(shared.day, slot)!.template).toBe(mealIn(day, slot)!.template);
      expect(mealIn(shared.day, slot)!.locked).toBe(mealIn(day, slot)!.locked);
    }
    expect(shared.day.meals.find((m) => m.slot === "extra")).toEqual({
      slot: "extra",
      link: "breakfast",
    });
    // Rows are tied to their meal's template rows again, so a re-fit keeps their bounds.
    expect(mealIn(shared.day, "lunch")!.items).toEqual(mealIn(day, "lunch")!.items);
  });

  it("brings back one meal, from the slot it came from", async () => {
    const shared = await open((await shareMeal(day, "lunch"))!);
    if (!shared.ok || shared.kind !== "meal") throw new Error(JSON.stringify(shared));
    expect(shared.meal.slot).toBe("lunch");
    expect(shared.meal.items).toEqual(mealIn(day, "lunch")!.items);
    expect(await shareMeal(EMPTY_DAY, "lunch")).toBeNull();
  });

  it("loads a shared meal into the slot the user picks, as shared", async () => {
    const shared = await open((await shareMeal(day, "lunch"))!);
    if (!shared.ok || shared.kind !== "meal") throw new Error(JSON.stringify(shared));
    const other = generateDay(EMPTY_DAY, MEALS, TABLE);
    const loaded = withSharedMeal(other, "extra", shared.meal, shared.adhoc);
    expect(loaded.meals.map((m) => m.slot)).toEqual(["breakfast", "lunch", "extra"]);
    expect(rows(loaded, "extra")).toEqual(rows(day, "lunch"));
    expect(rows(loaded, "lunch")).toEqual(rows(other, "lunch"));
  });

  it("never takes a pasted meal from a link that a save would not, nor one with recipe parts", async () => {
    const template = {
      id: "adhoc:abc",
      name: "Gluten bowl",
      slot: "lunch",
      items: [{ ingredient: "vital-wheat-gluten", grams: 100, role: "protein", min: 50, max: 200 }],
    };
    const shared = await open(
      await link({
        a: [template],
        d: [{ s: "lunch", t: "adhoc:abc", i: [["vital-wheat-gluten", 100]] }],
      }),
    );
    expect(shared.ok).toBe(false);
    if (!shared.ok) expect(shared.reason).toContain("pasted meal");
  });

  it("keeps a shared pasted meal apart from one of the same id the day already has", async () => {
    const mine = {
      id: "adhoc:same",
      name: "Mine",
      slot: "lunch" as const,
      items: [
        { ingredient: "brown-rice-cooked", grams: 100, role: "grain" as const, min: 50, max: 200 },
      ],
    };
    const theirs = {
      ...mine,
      name: "Theirs",
      items: [
        { ingredient: "quinoa-cooked", grams: 120, role: "grain" as const, min: 50, max: 200 },
      ],
    };
    const own = {
      ...generated,
      adhoc: [mine],
      meals: generated.meals.map((m) =>
        m.slot === "lunch"
          ? {
              ...m,
              template: "adhoc:same",
              name: "Mine",
              items: [{ ingredient: "brown-rice-cooked", grams: 100 }],
            }
          : m,
      ),
    };
    const meal = {
      template: "adhoc:same",
      name: "Theirs",
      slot: "lunch" as const,
      locked: false,
      items: [{ ingredient: "quinoa-cooked", grams: 120 }],
    };
    const loaded = withSharedMeal(own, "extra", meal, [theirs]);
    expect(loaded.adhoc.map((t) => t.name).sort()).toEqual(["Mine", "Theirs"]);
    expect(mealIn(loaded, "extra")!.template).not.toBe("adhoc:same");
    expect(mealIn(loaded, "lunch")!.template).toBe("adhoc:same");
  });

  it("carries a meal pasted from an AI answer with it", async () => {
    const prompt = buildPrompt(generated, "lunch", MEALS, TABLE);
    const dayHash = /"dayHash":\s*"([0-9a-f]+)"/.exec(prompt)![1];
    const pasted = readAnswer(
      JSON.stringify({
        v: 1,
        dayHash,
        name: "Tofu bowl",
        items: [
          { ingredient: "tofu-firm", role: "protein", grams: 150 },
          { ingredient: "black-beans-cooked", role: "legume", grams: 150 },
          { ingredient: "brown-rice-cooked", role: "grain", grams: 45 },
          { ingredient: "broccoli-boiled", role: "veg", grams: 200 },
          { ingredient: "olive-oil-ev", role: "fat", grams: 10 },
          { ingredient: "seitan-homemade", role: "protein", grams: 150 },
        ],
      }),
      generated,
      "lunch",
      MEALS,
      TABLE,
    );
    if (!pasted.ok) throw new Error(JSON.stringify(pasted.errors));
    const shared = await open(await shareDay(pasted.day));
    if (!shared.ok || shared.kind !== "day") throw new Error(JSON.stringify(shared));
    expect(shared.day.adhoc.map((t) => t.name)).toEqual(["Tofu bowl"]);
    expect(rows(shared.day, "lunch")).toEqual(rows(pasted.day, "lunch"));
  });

  it("is short: a day well under 600 characters, a meal under 300", async () => {
    expect((await shareDay(generated)).length).toBeLessThan(600);
    expect((await shareMeal(generated, "lunch"))!.length).toBeLessThan(300);
  });

  it("loads what checks out and names what it leaves out (unknown foods and meals)", async () => {
    const shared = await open(
      await link({
        d: [
          {
            s: "breakfast",
            t: "protein-shake",
            i: [
              ["soy-milk-unsweetened", 300],
              ["dragonfruit", 50],
              ["banana", -4],
            ],
          },
          { s: "lunch", t: "no-such-meal", i: [["brown-rice-cooked", 100]] },
          { s: "extra", c: "lunch" },
        ],
      }),
    );
    if (!shared.ok || shared.kind !== "day") throw new Error(JSON.stringify(shared));
    expect(rows(shared.day, "breakfast")).toEqual([["soy-milk-unsweetened", 300, false]]);
    expect(shared.day.meals.map((m) => m.slot)).toEqual(["breakfast"]);
    expect(shared.dropped.join(" | ")).toContain('"dragonfruit"');
    expect(shared.dropped.join(" | ")).toContain("Banana");
    expect(shared.dropped.join(" | ")).toContain('"no-such-meal"');
    expect(shared.dropped.join(" | ")).toContain("the copy at extra");
  });

  it("says so for a newer version, a garbled or damaged link, a too-long one or a bomb, and never throws", async () => {
    const good = await shareDay(generated);
    const cases: [string, RegExp][] = [
      [good.replace(/^v1\./, "v2."), /newer version/],
      ["hello", /no shared plan/],
      ["v1.###", /no shared plan/],
      [good.slice(0, 40), /damaged/],
      [`v1.${"A".repeat(9000)}`, /too long/],
      [await link(null, 1, " ".repeat(200_000)), /damaged/],
      [await link({ d: "x" }), /no shared plan/],
      [await link({ d: [] }), /no meal/],
    ];
    for (const [fragment, reason] of cases) {
      const shared = await open(fragment);
      expect(shared.ok, fragment.slice(0, 20)).toBe(false);
      if (!shared.ok) expect(shared.reason, fragment.slice(0, 20)).toMatch(reason);
    }
  });
});
