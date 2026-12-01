import {
  fitItems,
  fixedItems,
  mealFromTemplate,
  SLOTS,
  solve,
  type FitItem,
  type FitMeal,
  type FitTarget,
  type Meal,
  type MealRow,
  type MealTemplate,
  type Slot,
} from "./fit.ts";
import {
  add,
  eggCount,
  gramsInGroup,
  gramsTagged,
  MACROS,
  macroSplit,
  nutrientsOf,
  ZERO,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
} from "./nutrition.ts";
import { capsOf, plausible, type Plausibility } from "./realism.ts";
import { TARGETS } from "./targets.ts";

/** One day: breakfast and lunch, no snacks. */
export type DayPlan = Record<Slot, Meal | null>;
/** A locked meal keeps its grams while the rest of the day is generated around it. */
export type Locks = Record<Slot, boolean>;

export const NO_LOCKS: Locks = { breakfast: false, lunch: false };
export const EMPTY_DAY: DayPlan = { breakfast: null, lunch: null };

export interface Check {
  id: "meals" | "kcal" | "macros" | "fiber-veg" | "walnuts" | "eggs" | "realistic";
  label: string;
  pass: boolean;
  detail: string;
}

export interface MealReport {
  totals: Nutrients;
  split: MacroSplit;
  eggs: number;
}

/** A planned meal's report within its day: the realism gate includes its share of the day's kcal. */
export interface DayMealReport extends MealReport {
  realism: Plausibility;
}

export interface DayReport {
  meals: Record<Slot, DayMealReport | null>;
  totals: Nutrients;
  split: MacroSplit;
  vegetables: number;
  walnuts: number;
  checks: Check[];
}

/** Middle of the kcal range at the target split. */
export const DAY_TARGET: FitTarget = {
  kcal: (TARGETS.kcal.min + TARGETS.kcal.max) / 2,
  split: { ...TARGETS.macros },
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function walnutTarget(table: IngredientTable): number {
  for (const ing of table.values()) {
    const cup = ing.tags?.includes("walnut") ? ing.units?.cup : undefined;
    if (cup) return Math.round(cup * TARGETS.walnutsCups);
  }
  return TARGETS.walnutsFallbackGrams;
}

export function evaluateMeal(meal: Meal, table: IngredientTable): MealReport {
  const totals = nutrientsOf(meal.items, table);
  return { totals, split: macroSplit(totals), eggs: eggCount(meal.items, table) };
}

/** Every planned meal through the realism gate; a meal's kcal share only once the day is complete. */
function realismCheck(
  plan: DayPlan,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  dayKcal: number,
): { realism: Record<Slot, Plausibility | null>; check: Check } {
  const complete = SLOTS.every((s) => plan[s]);
  const realism = {} as Record<Slot, Plausibility | null>;
  for (const slot of SLOTS) {
    const meal = plan[slot];
    realism[slot] = meal && plausible(meal, templates, table, complete ? dayKcal : undefined);
  }
  const off = SLOTS.flatMap((slot) =>
    (realism[slot]?.problems ?? []).map((p) => `${slot}: ${p.detail}`),
  );
  const check: Check = {
    id: "realistic",
    label: "Realistic meals",
    pass: off.length === 0,
    detail: off.length === 0 ? "ok" : off.join("; "),
  };
  return { realism, check };
}

/** The day's totals and its daily checks, each meal's report and the realism gate for each. */
export function evaluateDay(
  plan: DayPlan,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayReport {
  const own = {} as Record<Slot, MealReport | null>;
  let totals = ZERO;
  for (const slot of SLOTS) {
    const meal = plan[slot];
    const report = meal ? evaluateMeal(meal, table) : null;
    own[slot] = report;
    if (report) totals = add(totals, report.totals);
  }
  const { realism, check: realistic } = realismCheck(plan, templates, table, totals.kcal);
  const meals = {} as Record<Slot, DayMealReport | null>;
  for (const slot of SLOTS) {
    const report = own[slot];
    const r = realism[slot];
    meals[slot] = report && r ? { ...report, realism: r } : null;
  }
  const items = SLOTS.flatMap((slot) => plan[slot]?.items ?? []);
  const split = macroSplit(totals);
  const vegetables = gramsInGroup(items, table, "vegetable");
  const walnuts = gramsTagged(items, table, "walnut");
  const walnutMin = walnutTarget(table);
  const missing = SLOTS.filter((slot) => !plan[slot]);
  const overEgged = SLOTS.filter((slot) => (own[slot]?.eggs ?? 0) > TARGETS.maxEggsPerMeal + 1e-9);
  const { kcal } = TARGETS;

  const checks: Check[] = [
    {
      id: "meals",
      label: "Breakfast and lunch",
      pass: missing.length === 0,
      detail: missing.length === 0 ? "both planned" : `no ${missing.join(" or ")} yet`,
    },
    {
      id: "kcal",
      label: `${kcal.min}-${kcal.max} kcal`,
      pass: totals.kcal >= kcal.min && totals.kcal <= kcal.max,
      detail: `${Math.round(totals.kcal)} kcal`,
    },
    {
      id: "macros",
      label: "30% protein / 30% carbs / 40% fat",
      pass: MACROS.every((m) => Math.abs(split[m] - TARGETS.macros[m]) <= TARGETS.macroTolerance),
      detail: MACROS.map((m) => pct(split[m])).join(" / "),
    },
    {
      id: "fiber-veg",
      label: "≥ 40 g fiber or 1 lb vegetables",
      pass: totals.fiber >= TARGETS.fiberMin || vegetables >= TARGETS.vegetablesMin,
      detail: `${Math.round(totals.fiber)} g fiber, ${Math.round(vegetables)} g vegetables`,
    },
    {
      id: "walnuts",
      label: "1/4 cup walnuts",
      pass: walnuts >= walnutMin,
      detail: `${Math.round(walnuts)} of ${walnutMin} g`,
    },
    {
      id: "eggs",
      label: "At most 3 eggs per meal",
      pass: overEgged.length === 0,
      detail: overEgged.length === 0 ? "ok" : `too many at ${overEgged.join(" and ")}`,
    },
    realistic,
  ];
  return { meals, totals, split, vegetables, walnuts, checks };
}

/** Template lookup for a planned meal. */
function templateOf(meal: Meal, templates: readonly MealTemplate[]): MealTemplate | undefined {
  return templates.find((t) => t.id === meal.template);
}

/** Make sure the day has its 1/4 cup of walnuts, in an unlocked meal (breakfast first). */
function withWalnuts(plan: DayPlan, locks: Locks, table: IngredientTable): DayPlan {
  const items = SLOTS.flatMap((slot) => plan[slot]?.items ?? []);
  if (gramsTagged(items, table, "walnut") > 0) return plan;
  const walnut = [...table.values()].find((i) => i.tags?.includes("walnut"));
  const slot = SLOTS.find((s) => plan[s] && !locks[s]);
  const meal = slot ? plan[slot] : null;
  if (!walnut || !slot || !meal) return plan;
  return {
    ...plan,
    [slot]: {
      ...meal,
      items: [...meal.items, { ingredient: walnut.id, grams: walnutTarget(table) }],
    },
  };
}

interface Part {
  slot: Slot;
  meal: Meal;
  fit: FitMeal;
}

/** Each planned meal as a fit: locked ones fixed, the rest with their bounds and caps. */
function fitParts(
  day: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Part[] {
  return SLOTS.flatMap((slot): Part[] => {
    const meal = day[slot];
    if (!meal) return [];
    const template = templateOf(meal, templates);
    const fit: FitMeal = locks[slot]
      ? { items: fixedItems(meal) }
      : { items: fitItems(meal, template, table), caps: capsOf(template) };
    return [{ slot, meal, fit }];
  });
}

/**
 * What to aim for, in order: 40 g fiber, else 1 lb of vegetables (a little over
 * either, as the floors are soft and grams get rounded) unless the vegetables
 * already carry the day; each with the meals' caps, then with them softened, as
 * the day's targets come first.
 */
function aims(items: readonly FitItem[], table: IngredientTable): FitTarget[] {
  const vegFloor = items.reduce(
    (s, i) => s + (table.get(i.ingredient)?.group === "vegetable" ? i.min : 0),
    0,
  );
  const day: FitTarget[] =
    vegFloor >= TARGETS.vegetablesMin
      ? [DAY_TARGET]
      : [
          { ...DAY_TARGET, fiber: TARGETS.fiberMin + 2 },
          { ...DAY_TARGET, vegetables: TARGETS.vegetablesMin + 10 },
        ];
  return [...day, ...day.map((aim) => ({ ...aim, caps: SOFT_CAPS }))];
}

/**
 * Re-fit the grams of the unlocked meals together so the whole day hits the
 * targets; locked meals keep their grams and count toward the day as they are.
 * Each unlocked meal stays close to its recipe from the meal list and within its
 * caps where the day allows; the realism check reports any cap it misses.
 */
export function balanceDay(
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  const day = withWalnuts(plan, locks, table);
  const parts = fitParts(day, locks, templates, table);
  const all = parts.flatMap((p) => p.fit.items);
  if (all.every((i) => i.min === i.max)) return day;

  const fitted = (target: FitTarget): DayPlan => {
    const fits = parts.map((p) => p.fit);
    const grams = solve(fits, target, table);
    const next: DayPlan = { ...day };
    parts.forEach(({ slot, meal }, j) => {
      const own = grams[j] ?? [];
      next[slot] = {
        ...meal,
        items: meal.items.map((p, i) => ({ ...p, grams: own[i] ?? p.grams })),
      };
    });
    return next;
  };
  let first: DayPlan | undefined;
  for (const aim of aims(all, table)) {
    const next = fitted(aim);
    if (meetsDay(next, templates, table)) return next;
    first ??= next;
  }
  return first ?? day;
}

/** How hard the caps pull when the day cannot be hit with them at full weight. */
const SOFT_CAPS = 0.1;
const DAY_CHECKS: readonly Check["id"][] = ["kcal", "macros", "fiber-veg"];

const meetsDay = (plan: DayPlan, templates: readonly MealTemplate[], table: IngredientTable) =>
  evaluateDay(plan, templates, table).checks.every((c) => c.pass || !DAY_CHECKS.includes(c.id));

/** Lower is better: failed checks first, then how far the day is from the targets. */
function score(plan: DayPlan, templates: readonly MealTemplate[], table: IngredientTable): number {
  const report = evaluateDay(plan, templates, table);
  const failed = report.checks.filter((c) => !c.pass).length;
  const off =
    Math.abs(report.totals.kcal - DAY_TARGET.kcal) / DAY_TARGET.kcal +
    MACROS.reduce((s, m) => s + Math.abs(report.split[m] - DAY_TARGET.split[m]), 0);
  return failed * 1000 + off;
}

export interface Option {
  template: MealTemplate;
  /** The whole day, balanced with this meal in the slot. */
  plan: DayPlan;
}

/**
 * Every meal on the list for a slot, each with the day balanced around it,
 * best fit first. The other meal stays as planned (refitted unless locked).
 */
export function options(
  slot: Slot,
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Option[] {
  const unlocked = { ...locks, [slot]: false };
  return templates
    .filter((t) => t.slot === slot)
    .map((template) => {
      const day = balanceDay(
        { ...plan, [slot]: mealFromTemplate(template) },
        unlocked,
        templates,
        table,
      );
      return { template, plan: day, score: score(day, templates, table) };
    })
    .sort((a, b) => a.score - b.score)
    .map(({ template, plan }) => ({ template, plan }));
}

/** Put a meal from the list in a slot and balance the day around it. */
export function chooseMeal(
  slot: Slot,
  template: MealTemplate,
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  const picked = { ...plan, [slot]: mealFromTemplate(template) };
  const day = fill(picked, locks, templates, table);
  return balanceDay(day, { ...locks, [slot]: false }, templates, table);
}

/** The next-best meal for a slot after the one planned there now. */
export function swapMeal(
  slot: Slot,
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  const ranked = options(slot, plan, locks, templates, table);
  const current = ranked.findIndex((o) => o.template.id === plan[slot]?.template);
  return ranked[(current + 1) % ranked.length]?.plan ?? plan;
}

/** Fill empty slots with their best-fitting meal. */
function fill(
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  let day = plan;
  for (const slot of SLOTS) {
    if (day[slot]) continue;
    // With nothing else planned yet, start from the first meal on the list.
    const other = SLOTS.find((s) => s !== slot);
    if (other && !day[other]) {
      const first = templates.find((t) => t.slot === slot);
      if (first) day = { ...day, [slot]: mealFromTemplate(first) };
      continue;
    }
    day = options(slot, day, locks, templates, table)[0]?.plan ?? day;
  }
  return day;
}

/** Generate the rest of the day: fill empty meals, then balance everything not locked. */
export function generateDay(
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  return balanceDay(fill(plan, locks, templates, table), locks, templates, table);
}

/**
 * A different day: locked meals stay, the first unlocked slot gets a random meal
 * other than the one there now, and the rest of the day is fitted around it.
 */
export function newDay(
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayPlan {
  const slot = SLOTS.find((s) => !locks[s]);
  if (!slot) return plan;
  const kept: DayPlan = {
    breakfast: locks.breakfast ? plan.breakfast : null,
    lunch: locks.lunch ? plan.lunch : null,
  };
  const choices = templates.filter((t) => t.slot === slot && t.id !== plan[slot]?.template);
  const pick = choices[Math.floor(Math.random() * choices.length)];
  return pick
    ? chooseMeal(slot, pick, kept, locks, templates, table)
    : generateDay(kept, locks, templates, table);
}

export interface SavedDay {
  plan: DayPlan;
  locks: Locks;
  /** The day was last set by the planner (generated, chosen, swapped or balanced), not by hand. */
  fitted: boolean;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function restoreMeal(
  v: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Meal | null | undefined {
  if (v === null) return null;
  if (
    !isObject(v) ||
    typeof v.template !== "string" ||
    typeof v.name !== "string" ||
    !Array.isArray(v.items)
  )
    return undefined;
  const template = templates.find((t) => t.id === v.template);
  if (!template) return undefined;
  const items: MealRow[] = [];
  for (const p of v.items as unknown[]) {
    if (!isObject(p) || typeof p.ingredient !== "string" || !table.has(p.ingredient))
      return undefined;
    if (typeof p.grams !== "number" || !Number.isFinite(p.grams) || p.grams < 0) return undefined;
    const row = p.templateRow;
    if (row === undefined) items.push({ ingredient: p.ingredient, grams: p.grams });
    else if (Number.isInteger(row) && template.items[row as number])
      items.push({ ingredient: p.ingredient, grams: p.grams, templateRow: row as number });
    else return undefined;
  }
  const saved = { template: v.template, name: v.name, items };
  return items.some((p) => p.templateRow !== undefined) ? saved : withTemplateRows(saved, template);
}

/** Saves from before rows knew their template row: match them to it by ingredient. */
function withTemplateRows(meal: Meal, template: MealTemplate): Meal {
  const free = template.items.map((t, i) => ({ ingredient: t.ingredient, i }));
  const items = meal.items.map((p) => {
    const at = free.findIndex((t) => t.ingredient === p.ingredient);
    return at < 0 ? p : { ...p, templateRow: free.splice(at, 1)[0]!.i };
  });
  return { ...meal, items };
}

/**
 * A saved day read back from storage, or null when it no longer fits the
 * current data (renamed ingredients or meals, a different shape).
 */
export function restoreDay(
  value: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SavedDay | null {
  if (!isObject(value) || !isObject(value.plan) || !isObject(value.locks)) return null;
  const breakfast = restoreMeal(value.plan.breakfast, templates, table);
  const lunch = restoreMeal(value.plan.lunch, templates, table);
  const { locks } = value;
  if (breakfast === undefined || lunch === undefined) return null;
  if (typeof locks.breakfast !== "boolean" || typeof locks.lunch !== "boolean") return null;
  return {
    plan: { breakfast, lunch },
    locks: { breakfast: locks.breakfast, lunch: locks.lunch },
    // Older saves have no flag: treat them as hand-edited, so nothing is re-fitted unasked.
    fitted: value.fitted === true,
  };
}
