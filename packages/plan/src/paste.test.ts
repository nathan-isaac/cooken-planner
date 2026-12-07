import { describe, expect, it } from "vite-plus/test";
import {
  addMeal,
  buildPrompt,
  chooseMeal,
  EMPTY_DAY,
  encodeSaved,
  evaluateDay,
  generateDay,
  linkMeal,
  mealCount,
  mealIn,
  MEALS,
  openSaved,
  plausible,
  readAnswer,
  removeMeal,
  roleRange,
  setItems,
  setLocked,
  TABLE,
  templatesOf,
  unlinkMeal,
  type Day,
  type PasteError,
  type Slot,
} from "./index.ts";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const templates = deepFreeze(structuredClone(MEALS));
const day: Day = deepFreeze(generateDay(EMPTY_DAY, templates, TABLE));

/** The hash the prompt asks the AI to echo back. */
const hashIn = (prompt: string) => /"dayHash":\s*"([0-9a-f]+)"/.exec(prompt)?.[1];
const hashOf = (d: Day, slot: Slot) => hashIn(buildPrompt(d, slot, templates, TABLE));

const LUNCH = [
  { ingredient: "tofu-firm", role: "protein", grams: 150 },
  { ingredient: "black-beans-cooked", role: "legume", grams: 150 },
  { ingredient: "brown-rice-cooked", role: "grain", grams: 120 },
  { ingredient: "broccoli-boiled", role: "veg", grams: 200 },
  { ingredient: "olive-oil-ev", role: "fat", grams: 10 },
  { ingredient: "soy-sauce", role: "flavour", grams: 15 },
  // 2026-12-05: with protein powder capped at 2 scoops, tofu and beans alone leave the day short.
  { ingredient: "seitan-homemade", role: "protein", grams: 150 },
];

const answer = (over: Record<string, unknown> = {}, d = day, slot: Slot = "lunch") => ({
  v: 1,
  dayHash: hashOf(d, slot),
  name: "Tofu, beans and rice",
  items: LUNCH,
  ...over,
});

const paste = (value: unknown, d = day, slot: Slot = "lunch") =>
  readAnswer(typeof value === "string" ? value : JSON.stringify(value), d, slot, templates, TABLE);

const kinds = (value: unknown, d = day, slot: Slot = "lunch") => {
  const result = paste(value, d, slot);
  return result.ok ? [] : result.errors.map((e: PasteError) => e.kind);
};

const withItem = (index: number, over: Record<string, unknown>) =>
  answer({ items: LUNCH.map((item, i) => (i === index ? { ...item, ...over } : item)) });

describe("the prompt for one meal", () => {
  it("carries the day's hash, the answer schema and only foods the user eats as they are", () => {
    const prompt = buildPrompt(day, "lunch", templates, TABLE);
    expect(hashIn(prompt)).toMatch(/^[0-9a-f]{8}$/);
    expect(prompt).toContain("Answer with JSON only");
    for (const key of ['"v": 1', '"name"', '"items"', '"ingredient"', '"role"', '"grams"'])
      expect(prompt).toContain(key);
    expect(prompt).toContain("tofu-firm");
    expect(prompt).not.toContain("vital-wheat-gluten");
  });

  it("states the user's rice rule: rice at 1/4 to 1/3 of the beans in a meal with both", () => {
    expect(buildPrompt(day, "lunch", templates, TABLE)).toContain(
      "In a meal with both, rice weighs 25-33% of the beans (any legume) by cooked weight",
    );
  });

  it("states the powder rule: mixed into a shake or yogurt, at most 2 scoops (2026-12-05)", () => {
    const prompt = buildPrompt(day, "lunch", templates, TABLE);
    expect(prompt).toContain(
      "vegan-protein-vanilla is mixed into something: a shake of at least 240 g liquid or yogurt, as the ratios below say; at most 2 scoops (70 g) a meal.",
    );
    expect(prompt).toContain(
      "In a meal with both, protein powder weighs at most 20% of the liquid",
    );
    expect(prompt).toContain(
      "In a meal with both, protein powder weighs at most 25% of the yogurt",
    );
  });

  it("drops a pasted meal with bare protein powder", () => {
    const bare = answer({
      items: [
        { ingredient: "pancakes-whole-wheat-homemade", role: "grain", grams: 150 },
        { ingredient: "vegan-protein-vanilla", role: "protein", grams: 35 },
        { ingredient: "blueberries-frozen", role: "fruit", grams: 100 },
      ],
    });
    const result = paste(bare);
    if (result.ok) throw new Error("a bare scoop of powder was accepted");
    expect(result.errors.map((e) => e.detail)).toContainEqual(
      expect.stringContaining("with nothing to mix it in (240 g liquid or yogurt)"),
    );
  });

  it("stands for one meal of the day as it is now", () => {
    expect(hashOf(day, "lunch")).toBe(hashOf(day, "lunch"));
    expect(hashOf(day, "breakfast")).not.toBe(hashOf(day, "lunch"));
    expect(hashOf(setLocked(day, "breakfast", true), "lunch")).not.toBe(hashOf(day, "lunch"));
  });
});

describe("reading a pasted answer", () => {
  it("re-fits the day around a valid meal, which passes the realism gate", () => {
    const result = paste(answer());
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const lunch = mealIn(result.day, "lunch")!;
    expect(lunch.name).toBe("Tofu, beans and rice");
    expect(lunch.items.map((p) => p.ingredient)).toEqual(LUNCH.map((p) => p.ingredient));
    const report = evaluateDay(result.day, templates, TABLE);
    const known = templatesOf(result.day, templates);
    const share = { kcal: report.totals.kcal, meals: mealCount(result.day) };
    expect(plausible(lunch, known, TABLE, share).pass).toBe(true);
    for (const id of ["kcal", "macros"] as const)
      expect(report.checks.find((c) => c.id === id)?.pass, id).toBe(true);
  });

  it("never trusts the AI's grams: the planner sets every amount within the row's role range", () => {
    const tiny = answer({ items: LUNCH.map((p) => ({ ...p, grams: 1 })) });
    const result = paste(tiny);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const report = evaluateDay(result.day, templates, TABLE);
    expect(report.checks.find((c) => c.id === "kcal")?.pass).toBe(true);
    for (const p of mealIn(result.day, "lunch")!.items) {
      const role = LUNCH.find((x) => x.ingredient === p.ingredient)!.role;
      const range = roleRange(role as Parameters<typeof roleRange>[0]);
      if (range) expect(p.grams).toBeGreaterThanOrEqual(range.min);
    }
  });

  it("shapes a row by its food's own range: half an avocado stays, oil stays a spoonful", () => {
    const items = [
      ...LUNCH.filter((p) => p.ingredient !== "olive-oil-ev"),
      { ingredient: "avocado", role: "fat", grams: 150 },
      { ingredient: "olive-oil-ev", role: "fat", grams: 60 },
    ];
    const result = paste(answer({ items }));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const row = (id: string) => result.template.items.find((i) => i.ingredient === id);
    expect(row("avocado")).toMatchObject({ grams: 150, min: 30, max: 200 });
    expect(row("olive-oil-ev")).toMatchObject({ grams: 30, max: 30 });
  });

  it("counts tortillas whole: grams round to whole tortillas, more than 4 is an error", () => {
    const wrap = (grams: number) =>
      answer({
        items: [
          ...LUNCH.filter((p) => p.ingredient !== "brown-rice-cooked"),
          { ingredient: "tortilla-flour-vista-hermosa", role: "grain", grams },
        ],
      });
    const result = paste(wrap(200));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const row = (d: typeof result.day) =>
      mealIn(d, "lunch")!.items.find((p) => p.ingredient === "tortilla-flour-vista-hermosa");
    expect(row(result.day)?.grams).toBe(162);
    const one = paste(wrap(20));
    if (!one.ok) throw new Error(JSON.stringify(one.errors));
    expect(row(one.day)?.grams).toBe(81);
    expect(kinds(wrap(500))).toEqual(["grams"]);
  });

  it("asks the AI for at most 3 eggs a meal (the user may pick up to 6 by hand)", () => {
    const prompt = buildPrompt(day, "lunch", templates, TABLE);
    expect(prompt).toContain("whole eggs only, 1-3 a meal");
  });

  it("counts eggs whole: grams round to whole eggs of 50 g, more than 3 is an error", () => {
    const eggs = (grams: number) =>
      answer({ items: [...LUNCH, { ingredient: "egg", role: "protein", grams }] });
    const row = (grams: number) => {
      const result = paste(eggs(grams));
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      return mealIn(result.day, "lunch")!.items.find((p) => p.ingredient === "egg")?.grams;
    };
    expect(row(120)).toBe(100);
    expect(row(20)).toBe(50);
    expect(row(170)).toBe(150);
    expect(kinds(eggs(180))).toEqual(["grams"]);
  });

  it("keeps another meal's locked ingredient as it is when the day is re-fitted around the paste", () => {
    const breakfast = mealIn(day, "breakfast")!;
    const row = breakfast.items.findIndex((p) => p.ingredient !== "walnuts");
    const grams = breakfast.items[row]!.grams + 7;
    const locked = setItems(
      day,
      "breakfast",
      breakfast.items.map((p, i) => (i === row ? { ...p, grams, locked: true } : p)),
    );
    const result = paste(answer({}, locked), locked);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(mealIn(result.day, "breakfast")!.items[row]).toMatchObject({ grams, locked: true });
  });

  it("keeps the pasted meal in the day across a save and reload, and drops pasted meals no longer eaten", () => {
    const first = paste(answer());
    if (!first.ok) throw new Error(JSON.stringify(first.errors));
    const again = paste(answer({ name: "Tofu bowl" }, first.day), first.day);
    if (!again.ok) throw new Error(JSON.stringify(again.errors));
    expect(again.day.adhoc.map((t) => t.name)).toEqual(["Tofu bowl"]);
    const saved = { day: again.day, fitted: true, snapped: again.snapped };
    const stored = { current: JSON.stringify(encodeSaved(saved, templates)), previous: null };
    expect(openSaved(stored, templates, TABLE).saved).toEqual(saved);
  });

  it("drops a pasted meal as soon as no meal eats it, whatever took it out", () => {
    const pasted = paste(answer());
    if (!pasted.ok) throw new Error(JSON.stringify(pasted.errors));
    const kept = (d: Day) => d.adhoc.map((t) => t.name);
    const other = templates.find((t) => t.slot === "lunch" && t.id !== pasted.template.id)!;
    expect(kept(chooseMeal("lunch", other, pasted.day, templates, TABLE))).toEqual([]);
    expect(kept(linkMeal(pasted.day, "lunch", "breakfast"))).toEqual([]);
    const copied = linkMeal(pasted.day, "extra", "lunch");
    expect(kept(unlinkMeal(copied, "extra"))).toEqual(["Tofu, beans and rice"]);
    expect(kept(removeMeal(unlinkMeal(copied, "extra"), "lunch"))).toEqual([
      "Tofu, beans and rice",
    ]);

    const third = addMeal("extra", day, templates, TABLE);
    const extra = paste(answer({}, third, "extra"), third, "extra");
    if (!extra.ok) throw new Error(JSON.stringify(extra.errors));
    expect(kept(extra.day)).toEqual(["Tofu, beans and rice"]);
    expect(kept(removeMeal(extra.day, "extra"))).toEqual([]);
  });

  it("knows a broth-based answer for a soup, and keeps it a soup across a save and reload", () => {
    const soup = [
      { ingredient: "bone-broth-chicken", role: "broth", grams: 400 },
      { ingredient: "tofu-firm", role: "protein", grams: 200 },
      { ingredient: "chickpeas-cooked", role: "legume", grams: 150 },
      { ingredient: "egg-noodles-cooked", role: "grain", grams: 150 },
      { ingredient: "carrot", role: "veg", grams: 100 },
      { ingredient: "broccoli-boiled", role: "veg", grams: 150 },
      { ingredient: "olive-oil-ev", role: "fat", grams: 10 },
    ];
    const result = paste(answer({ name: "Tofu noodle soup", items: soup }));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.template.kind).toBe("soup");
    expect(paste(answer())).toMatchObject({ template: { kind: "plate" } });
    const saved = { day: result.day, fitted: true, snapped: result.snapped };
    const stored = { current: JSON.stringify(encodeSaved(saved, templates)), previous: null };
    expect(openSaved(stored, templates, TABLE).saved).toEqual(saved);
  });

  it("gives a linked copy a meal of its own and leaves the meal it copied as it was", () => {
    const twice = linkMeal(day, "extra", "breakfast");
    const result = paste(answer({}, twice, "extra"), twice, "extra");
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(mealIn(result.day, "extra")?.name).toBe("Tofu, beans and rice");
    expect(mealIn(result.day, "breakfast")?.template).toBe(mealIn(day, "breakfast")?.template);
  });
});

describe("a pasted answer with something wrong", () => {
  const cases: [string, PasteError["kind"], unknown][] = [
    ["not JSON", "json", "Sure! Here is a meal: tofu and rice"],
    ["not an object", "json", "[1, 2, 3]"],
    ["another version", "version", answer({ v: 2 })],
    ["a made-up hash", "stale", answer({ dayHash: "00000000" })],
    ["an empty name", "name", answer({ name: "  " })],
    ["a name too long", "name", answer({ name: "x".repeat(81) })],
    ["no items", "items", answer({ items: [] })],
    ["too many items", "items", answer({ items: Array.from({ length: 21 }, () => LUNCH[0]) })],
    ["an item that is not an object", "items", answer({ items: [...LUNCH, "salt"] })],
    ["an unknown ingredient", "ingredient", withItem(0, { ingredient: "unicorn" })],
    ["a recipe-only part", "ingredient", withItem(0, { ingredient: "vital-wheat-gluten" })],
    ["an unknown role", "role", withItem(0, { role: "snack" })],
    ["a role the ingredient cannot have", "ingredient-role", withItem(0, { role: "liquid" })],
    ["grams as text", "grams", withItem(0, { grams: "150" })],
    ["no grams", "grams", withItem(0, { grams: null })],
    ["negative grams", "grams", withItem(0, { grams: -5 })],
    ["far too many grams", "grams", withItem(0, { grams: 5000 })],
    ["too much seasoning", "grams", withItem(5, { grams: 200 })],
    [
      "too many eggs",
      "grams",
      answer({ items: [...LUNCH, { ingredient: "egg", role: "protein", grams: 300 }] }),
    ],
    ["the same ingredient twice", "duplicate", answer({ items: [...LUNCH, LUNCH[1]] })],
    [
      "a meal no one would make",
      "implausible",
      answer({
        items: [
          { ingredient: "lettuce-red-leaf", role: "veg", grams: 200 },
          { ingredient: "salt", role: "flavour", grams: 1 },
        ],
      }),
    ],
  ];
  it.each(cases)("%s is rejected (%s)", (_, kind, value) => {
    expect(kinds(value)).toContain(kind);
  });

  it("is stale once the day changes after the prompt was copied", () => {
    const changed = setLocked(day, "breakfast", true);
    expect(kinds(answer(), changed)).toEqual(["stale"]);
  });

  it("is refused for a locked meal", () => {
    const locked = setLocked(day, "lunch", true);
    expect(kinds(answer({}, locked), locked)).toEqual(["locked"]);
  });

  it("explains every error in words", () => {
    const result = paste(answer({ v: 3, name: "", items: [] }));
    expect(result.ok).toBe(false);
    if (!result.ok) for (const e of result.errors) expect(e.detail.length).toBeGreaterThan(5);
  });
});

/** A small seeded random generator (mulberry32), so failures reproduce. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("fuzzed pastes", () => {
  const rand = random(20261130);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const CHARS = '{}[]":,.-0123456789 abcdefghijklmnopqrstuvwxyz\n\\'.split("");
  const text = () => Array.from({ length: Math.floor(rand() * 200) }, () => pick(CHARS)).join("");
  const anyValue = (depth = 0): unknown => {
    const leaves = [
      () => null,
      () => rand() < 0.5,
      () => (rand() - 0.5) * 10 ** Math.floor(rand() * 8),
      () => pick(["", "x", "lunch", "tofu-firm", "protein", "1", "NaN", "__proto__"]),
    ];
    if (depth > 3 || rand() < 0.4) return pick(leaves)();
    if (rand() < 0.5)
      return Array.from({ length: Math.floor(rand() * 4) }, () => anyValue(depth + 1));
    const keys = ["v", "dayHash", "name", "items", "ingredient", "role", "grams", "constructor"];
    return Object.fromEntries(
      Array.from({ length: Math.floor(rand() * 5) }, () => [pick(keys), anyValue(depth + 1)]),
    );
  };
  const mutated = () => {
    const a = structuredClone(answer()) as Record<string, unknown> & { items: unknown[] };
    for (let n = 1 + Math.floor(rand() * 3); n > 0; n--) {
      const roll = rand();
      if (roll < 0.3) a[pick(Object.keys(a))] = anyValue(2);
      else if (roll < 0.5) delete a[pick(Object.keys(a))];
      else if (Array.isArray(a.items) && a.items.length) {
        const at = Math.floor(rand() * a.items.length);
        const item = a.items[at];
        if (rand() < 0.3) a.items.push(item);
        else if (rand() < 0.5) a.items.splice(at, 1);
        else if (typeof item === "object" && item)
          a.items[at] = { ...item, [pick(["ingredient", "role", "grams"])]: anyValue(3) };
      }
    }
    return JSON.stringify(a);
  };
  const before = structuredClone(day);
  const inputs = [
    ...Array.from({ length: 150 }, text),
    ...Array.from({ length: 150 }, () => JSON.stringify(anyValue())),
    ...Array.from({ length: 150 }, mutated),
  ];

  it("never throw and never change the day: each is a meal or a list of errors", () => {
    for (const input of inputs) {
      const result = readAnswer(input, day, "lunch", templates, TABLE);
      expect(result.ok || result.errors.length > 0, input).toBe(true);
    }
    expect(day).toEqual(before);
  });
});
