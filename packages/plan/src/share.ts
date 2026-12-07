import { AD_HOC, dayOf, isLinked, mealIn, type Day, type DayMeal, type OwnMeal } from "./day.ts";
import { SLOTS, type MealRow, type MealTemplate, type Slot } from "./fit.ts";
import { isObject } from "./json.ts";
import type { IngredientTable } from "./nutrition.ts";
import { adhocId } from "./paste.ts";
import { restoreTemplate, withTemplateRows } from "./saved.ts";

/**
 * A day or one meal in a link (2026-12-06, user: "make it so that you can store state in the URL,
 * that way meals can be shared"). The fragment is `v1.` and the base64url of a deflated, compact
 * JSON: each meal's slot, meal id, lock and rows (food id, grams, lock), copies by slot, and the
 * meals pasted for the day. Never names or nutrition: those come from the data on opening.
 */
export const SHARE_VERSION = 1;

/** The most a link may carry: its text, the JSON inside, and rows in a meal. */
const LIMITS = {
  link: 8000,
  json: 65536,
  rows: 30,
  meals: 3,
  adhoc: 3,
  grams: 5000,
  name: 80,
} as const;

interface SharedMealJson {
  /** Slot. */
  s: Slot;
  /** Meal id (from the list, or a pasted one in `a`). */
  t: string;
  /** Locked meal. */
  l?: 1;
  /** Rows: food id, grams, and 1 when its amount is locked. */
  i: [string, number, 1?][];
}

interface SharedJson {
  /** A day: its meals; a copy is `{ s, c }`, the slot it copies. */
  d?: (SharedMealJson | { s: Slot; c: Slot })[];
  /** One meal. */
  m?: SharedMealJson;
  /** The meals pasted for the day that these use. */
  a?: unknown[];
}

/** What a link opens: a whole day, or one meal (its slot where it came from), and what was left out. */
export type Shared =
  | { ok: true; kind: "day"; day: Day; dropped: string[] }
  | { ok: true; kind: "meal"; meal: OwnMeal; adhoc: MealTemplate[]; dropped: string[] }
  | { ok: false; reason: string };

const rowsOf = (meal: OwnMeal): SharedMealJson["i"] =>
  meal.items.map((p) => (p.locked ? [p.ingredient, p.grams, 1] : [p.ingredient, p.grams]));

const mealJson = (meal: OwnMeal): SharedMealJson => ({
  s: meal.slot,
  t: meal.template,
  ...(meal.locked ? { l: 1 as const } : {}),
  i: rowsOf(meal),
});

/** The pasted meals that these meals eat, as the save keeps them. */
const adhocFor = (adhoc: readonly MealTemplate[], meals: readonly OwnMeal[]) =>
  adhoc.filter((t) => meals.some((m) => m.template === t.id));

/** The link fragment (without `#`) for the whole day. */
export async function shareDay(day: Day): Promise<string> {
  const own = day.meals.filter((m): m is OwnMeal => !isLinked(m));
  const json: SharedJson = {
    d: day.meals.map((m) => (isLinked(m) ? { s: m.slot, c: m.link } : mealJson(m))),
  };
  const adhoc = adhocFor(day.adhoc, own);
  if (adhoc.length) json.a = adhoc;
  return pack(json);
}

/** The link fragment (without `#`) for the meal eaten at a slot; none when the slot has none. */
export async function shareMeal(day: Day, slot: Slot): Promise<string | null> {
  const meal = mealIn(day, slot);
  if (!meal) return null;
  const json: SharedJson = { m: mealJson({ ...meal, slot }) };
  const adhoc = adhocFor(day.adhoc, [meal]);
  if (adhoc.length) json.a = adhoc;
  return pack(json);
}

/**
 * Read a link fragment (with or without `#`). Strict: only foods and meals the data knows, grams
 * a number over 0, at most 3 meals of 30 rows; what does not check out is left out and named in
 * `dropped`. Never throws.
 */
export async function openShared(
  fragment: string,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Promise<Shared> {
  const found = /^#?v(\d+)\.([A-Za-z0-9_-]+)$/.exec(fragment.trim());
  if (!found) return { ok: false, reason: "This link holds no shared plan." };
  if (Number(found[1]) !== SHARE_VERSION)
    return {
      ok: false,
      reason:
        Number(found[1]) > SHARE_VERSION
          ? "This link was made by a newer version of the planner; reload the page to get it."
          : "This link is from an older format the planner no longer reads.",
    };
  if (found[2]!.length > LIMITS.link)
    return { ok: false, reason: "This link is too long to be a plan." };
  let json: unknown;
  try {
    json = JSON.parse(await unpack(found[2]!));
  } catch {
    return { ok: false, reason: "This link is damaged: part of it is missing or changed." };
  }
  if (!isObject(json)) return { ok: false, reason: "This link holds no shared plan." };
  return readShared(json, templates, table);
}

function readShared(
  json: Record<string, unknown>,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Shared {
  const dropped: string[] = [];
  const adhoc: MealTemplate[] = [];
  for (const v of Array.isArray(json.a) ? json.a.slice(0, LIMITS.adhoc) : []) {
    const t = readAdhoc(v, table);
    if (t && !adhoc.some((a) => a.id === t.id)) adhoc.push(t);
    else dropped.push("a pasted meal that does not check out");
  }
  const known = [...templates, ...adhoc];
  if (isObject(json.m)) {
    const meal = readMeal(json.m, known, table, dropped);
    if (!meal)
      return { ok: false, reason: dropped.join("; ") || "The shared meal does not check out." };
    return { ok: true, kind: "meal", meal, adhoc: adhocFor(adhoc, [meal]), dropped };
  }
  if (!Array.isArray(json.d)) return { ok: false, reason: "This link holds no shared plan." };
  const meals: DayMeal[] = [];
  for (const v of json.d.slice(0, LIMITS.meals)) {
    if (!isObject(v) || !isSlot(v.s) || meals.some((m) => m.slot === v.s)) {
      dropped.push("a meal with no slot of its own");
      continue;
    }
    if ("c" in v) {
      if (isSlot(v.c) && v.c !== v.s) meals.push({ slot: v.s, link: v.c });
      else dropped.push(`the copy at ${v.s}`);
      continue;
    }
    const meal = readMeal(v, known, table, dropped);
    if (meal) meals.push(meal);
  }
  // Copies of a meal that did not come through go too.
  const own = (slot: Slot) => meals.some((m) => m.slot === slot && !isLinked(m));
  const kept = meals.filter((m) => {
    const ok = !isLinked(m) || own(m.link);
    if (!ok) dropped.push(`the copy at ${m.slot}`);
    return ok;
  });
  if (!kept.some((m) => !isLinked(m)))
    return {
      ok: false,
      reason: dropped.join("; ") || "The shared day has no meal that checks out.",
    };
  return { ok: true, kind: "day", day: dayOf(kept, adhoc), dropped };
}

const isSlot = (v: unknown): v is Slot => SLOTS.includes(v as Slot);

/**
 * A pasted meal carried by a link: checked like a save's and like a pasted answer (no recipe
 * parts, few rows, a short name), its id the hash of its content (adhocId).
 */
function readAdhoc(v: unknown, table: IngredientTable): MealTemplate | null {
  const t = restoreTemplate(v, table);
  if (!t || t.name.length > LIMITS.name || t.items.length > LIMITS.rows) return null;
  if (t.items.some((i) => table.get(i.ingredient)?.recipeOnly)) return null;
  return adhocId(t) === t.id ? t : null;
}

function readMeal(
  v: Record<string, unknown>,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  dropped: string[],
): OwnMeal | null {
  if (!isSlot(v.s) || typeof v.t !== "string") {
    dropped.push("a meal that does not check out");
    return null;
  }
  const template = templates.find((t) => t.id === v.t);
  if (!template) {
    dropped.push(
      v.t.startsWith(AD_HOC)
        ? "a pasted meal that is missing"
        : `the meal "${v.t}" (not on the list)`,
    );
    return null;
  }
  const items: MealRow[] = [];
  for (const r of Array.isArray(v.i) ? v.i.slice(0, LIMITS.rows) : []) {
    const [id, grams, lock] = Array.isArray(r) ? r : [];
    const food = typeof id === "string" ? table.get(id) : undefined;
    if (!food || food.recipeOnly) {
      dropped.push(
        `the food "${String(id).slice(0, 40)}" in ${template.name} (not in the catalog)`,
      );
      continue;
    }
    if (
      typeof grams !== "number" ||
      !Number.isFinite(grams) ||
      grams <= 0 ||
      grams > LIMITS.grams
    ) {
      dropped.push(`${food.name} in ${template.name} (its grams do not check out)`);
      continue;
    }
    items.push({ ingredient: food.id, grams, ...(lock === 1 ? { locked: true } : {}) });
  }
  if (!items.length) {
    dropped.push(`${template.name} (no food in it checks out)`);
    return null;
  }
  const meal = withTemplateRows({ template: template.id, name: template.name, items }, template);
  return { ...meal, slot: v.s, locked: v.l === 1 };
}

/** JSON, deflated, as base64url, with the version in front. */
async function pack(json: SharedJson): Promise<string> {
  const bytes = await through(
    new CompressionStream("deflate-raw"),
    new TextEncoder().encode(JSON.stringify(json)),
  );
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return `v${SHARE_VERSION}.${btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** The JSON text in a link's payload, at most LIMITS.json bytes of it. */
async function unpack(payload: string): Promise<string> {
  const text = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  const json = await through(new DecompressionStream("deflate-raw"), bytes, LIMITS.json);
  return new TextDecoder("utf-8", { fatal: true }).decode(json);
}

/** Bytes through a (de)compression stream, stopping past `cap` bytes out. */
async function through(
  stream: CompressionStream | DecompressionStream,
  bytes: Uint8Array<ArrayBuffer>,
  cap = Infinity,
) {
  const writer = stream.writable.getWriter();
  void writer.write(bytes).catch(() => {});
  void writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      await reader.cancel();
      throw new Error("too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
