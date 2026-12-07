import {
  MAIN_SLOTS,
  mealFromTemplate,
  SLOTS,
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
  scale,
  ZERO,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
} from "./nutrition.ts";
import { plausible, type Plausibility } from "./realism.ts";
import { TARGETS } from "./targets.ts";

/** A planned meal with its own grams. A locked one keeps them while the rest of the day is fitted. */
export interface OwnMeal extends Meal {
  slot: Slot;
  locked: boolean;
}

/**
 * The same meal as another slot's (linked): one set of grams, eaten once per
 * copy. It has no grams or lock of its own; edits and the lock go to the meal
 * it copies. Always a copy of an own meal, never of another copy.
 */
export interface LinkedMeal {
  slot: Slot;
  link: Slot;
}

export type DayMeal = OwnMeal | LinkedMeal;

/**
 * One day: its meals in slot order (breakfast and lunch, an optional third
 * meal), at most one per slot; and meals made up for this day only (`adhoc`),
 * which its meals may use as templates alongside the meal list, kept while
 * some meal eats them.
 */
export interface Day {
  meals: readonly DayMeal[];
  adhoc: readonly MealTemplate[];
}

export const EMPTY_DAY: Day = { meals: [], adhoc: [] };

/** How the id of a meal made up for one day (see `Day.adhoc`) starts. */
export const AD_HOC = "adhoc:";

/** The slots a day shows and fills: breakfast and lunch always, the third meal when it has one. */
export const slotsOf = (day: Day): Slot[] =>
  SLOTS.filter((s) => MAIN_SLOTS.some((m) => m === s) || day.meals.some((m) => m.slot === s));

/** A slot's meal as eaten: its own, or the one it copies (`link`), and how often the day eats it. */
export interface Planned {
  slot: Slot;
  meal: OwnMeal;
  link?: Slot;
  count: number;
}

export const isLinked = (m: DayMeal): m is LinkedMeal => "link" in m;

/** The meal list plus the day's own meals. */
export const templatesOf = (day: Day, templates: readonly MealTemplate[]) =>
  day.adhoc.length ? [...templates, ...day.adhoc] : templates;

const own = (day: Day, slot: Slot): OwnMeal | undefined => {
  const m = day.meals.find((x) => x.slot === slot);
  return m && !isLinked(m) ? m : undefined;
};

/** The meal eaten at a slot: its own, or the one it is a copy of. */
export function mealIn(day: Day, slot: Slot): OwnMeal | undefined {
  const m = day.meals.find((x) => x.slot === slot);
  return m && isLinked(m) ? own(day, m.link) : m;
}

/** How many times the day eats an own meal: once, plus once per copy. */
const countOf = (day: Day, slot: Slot) =>
  1 + day.meals.filter((m) => isLinked(m) && m.link === slot).length;

/** Every slot's meal as eaten, in slot order. */
export function planned(day: Day): Planned[] {
  return day.meals.flatMap((m): Planned[] => {
    const meal = mealIn(day, isLinked(m) ? m.link : m.slot);
    if (!meal) return [];
    const count = countOf(day, meal.slot);
    return [
      isLinked(m) ? { slot: m.slot, meal, link: m.link, count } : { slot: m.slot, meal, count },
    ];
  });
}

/** The own meals with how often each is eaten. */
export const owners = (day: Day) => planned(day).filter((p) => !p.link);

/** Meals eaten in the day, each copy counted. */
export const mealCount = (day: Day) => day.meals.length;

const bySlot = (a: DayMeal, b: DayMeal) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot);

/**
 * The day with these meals in slot order. A meal made up for the day goes as
 * soon as no meal eats it, so every change that takes one out drops it.
 */
function withMeals(day: Day, meals: readonly DayMeal[]): Day {
  const eaten = new Set(meals.flatMap((m) => (isLinked(m) ? [] : [m.template])));
  return { meals: [...meals].sort(bySlot), adhoc: day.adhoc.filter((t) => eaten.has(t.id)) };
}

/** The day with a slot's entry replaced (or added, in slot order). */
const put = (day: Day, meal: DayMeal): Day =>
  withMeals(day, [...day.meals.filter((m) => m.slot !== meal.slot), meal]);

/** Change the own meal eaten at a slot (a copy's edits go to the meal it copies). */
function update(day: Day, slot: Slot, f: (m: OwnMeal) => OwnMeal): Day {
  const meal = mealIn(day, slot);
  return meal ? put(day, f(meal)) : day;
}

/** A meal from the list at a slot, unlocked; copies of the slot's meal follow it. */
export const withTemplate = (day: Day, slot: Slot, template: MealTemplate): Day =>
  put(day, { ...mealFromTemplate(template), slot, locked: false });

export const setItems = (day: Day, slot: Slot, items: MealRow[]): Day =>
  update(day, slot, (m) => ({ ...m, items }));

/** Lock or unlock a slot's meal; for a copy, the meal it copies (one set of grams). */
export const setLocked = (day: Day, slot: Slot, locked: boolean): Day =>
  update(day, slot, (m) => ({ ...m, locked }));

/** A row with its ingredient lock taken off. */
export function unlockedRow(p: MealRow): MealRow {
  const row = { ...p };
  delete row.locked;
  return row;
}

/** Lock or unlock one row's grams at a slot (a copy's, in the meal it copies). */
export const setRowLocked = (day: Day, slot: Slot, index: number, locked: boolean): Day =>
  update(day, slot, (m) => ({
    ...m,
    items: m.items.map((p, i) =>
      i !== index ? p : locked ? { ...p, locked: true } : unlockedRow(p),
    ),
  }));

/** A day of these meals (in slot order) and the pasted meals they eat. */
export const dayOf = (meals: readonly DayMeal[], adhoc: readonly MealTemplate[]): Day =>
  withMeals({ meals: [], adhoc }, meals);

/**
 * The day with a shared meal eaten at `slot` (added when the day has none there): its grams and
 * locks as shared, its pasted meal brought along; copies of the slot follow it. A pasted meal of
 * the same id but other rows than one the day has comes in under an id of its own.
 */
export function withSharedMeal(
  day: Day,
  slot: Slot,
  meal: OwnMeal,
  adhoc: readonly MealTemplate[],
): Day {
  let template = meal.template;
  const brought: MealTemplate[] = [];
  for (const t of adhoc) {
    const mine = day.adhoc.find((a) => a.id === t.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(t)) continue;
    const id = mine ? `${t.id}-shared` : t.id;
    if (t.id === template) template = id;
    brought.push({ ...t, id });
  }
  return put({ ...day, adhoc: [...day.adhoc, ...brought] }, { ...meal, template, slot });
}

/** A copy of the meal at `slot` becomes a meal of its own at `at`, same grams and lock. */
const freeCopy = (meal: OwnMeal, at: Slot): OwnMeal => ({
  ...meal,
  slot: at,
  items: meal.items.map((p) => ({ ...p })),
});

/**
 * Make `slot` the same meal as `to` (linked), adding the slot if the day has
 * none there yet. Copies of `slot` follow it to `to`'s meal. Nothing changes
 * when `to` has no meal or is already `slot`'s.
 */
export function linkMeal(day: Day, slot: Slot, to: Slot): Day {
  const target = mealIn(day, to);
  if (!target || target.slot === slot) return day;
  const link = (at: Slot): LinkedMeal => ({ slot: at, link: target.slot });
  const meals = day.meals.map((m) => (isLinked(m) && m.link === slot ? link(m.slot) : m));
  return put({ ...day, meals }, link(slot));
}

/** A linked copy becomes a free copy: the same grams and lock, from now on its own. */
export function unlinkMeal(day: Day, slot: Slot): Day {
  const m = day.meals.find((x) => x.slot === slot);
  const meal = m && isLinked(m) ? own(day, m.link) : undefined;
  return meal ? put(day, freeCopy(meal, slot)) : day;
}

/** Take a slot's meal out of the day; its first copy, if any, takes over its grams. */
export function removeMeal(day: Day, slot: Slot): Day {
  const meal = own(day, slot);
  const heir = meal && day.meals.find((m) => isLinked(m) && m.link === slot);
  let next = withMeals(
    day,
    day.meals.filter((m) => m.slot !== slot),
  );
  if (meal && heir) {
    next = put(next, freeCopy(meal, heir.slot));
    for (const m of next.meals)
      if (isLinked(m) && m.link === slot) next = put(next, { slot: m.slot, link: heir.slot });
  }
  return next;
}

export interface Check {
  // No eggs check (2026-12-06): the planner picks at most 3 a meal, the user may pick up to 6.
  id: "meals" | "kcal" | "macros" | "fiber-veg" | "walnuts" | "realistic";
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
  /** Each planned slot's meal, per copy (a copy reports the meal it copies). */
  meals: Partial<Record<Slot, DayMealReport>>;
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

/** How far a day's totals are from DAY_TARGET: kcal as a share of it, plus each macro share's gap. */
export function distance(totals: Nutrients): number {
  const split = macroSplit(totals);
  const kcal = Math.abs(totals.kcal - DAY_TARGET.kcal) / DAY_TARGET.kcal;
  return kcal + MACROS.reduce((s, m) => s + Math.abs(split[m] - DAY_TARGET.split[m]), 0);
}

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

/** "breakfast", or "breakfast and lunch" for a meal eaten twice. */
const eatenAt = (day: Day, slot: Slot) =>
  planned(day)
    .filter((p) => p.meal.slot === slot)
    .map((p) => p.slot)
    .join(" and ");

/**
 * Every own meal through the realism gate, once for all its copies; its kcal
 * share only once the day has both main meals.
 */
function realismCheck(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  dayKcal: number,
): { realism: Map<Slot, Plausibility>; check: Check } {
  const complete = MAIN_SLOTS.every((s) => mealIn(day, s));
  const share = complete ? { kcal: dayKcal, meals: mealCount(day) } : undefined;
  const known = templatesOf(day, templates);
  const realism = new Map<Slot, Plausibility>();
  for (const { meal } of owners(day)) realism.set(meal.slot, plausible(meal, known, table, share));
  const off = [...realism].flatMap(([slot, r]) =>
    r.problems.map((p) => `${eatenAt(day, slot)}: ${p.detail}`),
  );
  const check: Check = {
    id: "realistic",
    label: "Realistic meals",
    pass: off.length === 0,
    detail: off.length === 0 ? "ok" : off.join("; "),
  };
  return { realism, check };
}

/** What the day eats in all: each own meal once per copy. */
export const dayTotals = (day: Day, table: IngredientTable): Nutrients =>
  owners(day).reduce((t, p) => add(t, scale(nutrientsOf(p.meal.items, table), p.count)), ZERO);

/** The day's totals (each copy of a meal counted), its daily checks and each slot's report. */
export function evaluateDay(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayReport {
  const eaten = planned(day);
  const reports = new Map(owners(day).map((p) => [p.meal.slot, evaluateMeal(p.meal, table)]));
  const totals = dayTotals(day, table);
  const { realism, check: realistic } = realismCheck(day, templates, table, totals.kcal);
  const meals: DayReport["meals"] = {};
  for (const { slot, meal } of eaten)
    meals[slot] = { ...reports.get(meal.slot)!, realism: realism.get(meal.slot)! };

  const items = eaten.flatMap((p) => p.meal.items);
  const split = macroSplit(totals);
  const vegetables = gramsInGroup(items, table, "vegetable");
  const walnuts = gramsTagged(items, table, "walnut");
  const walnutMin = walnutTarget(table);
  const missing = MAIN_SLOTS.filter((slot) => !mealIn(day, slot));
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
      pass: walnuts >= walnutMin - 1e-9,
      detail: `${Math.round(walnuts)} of ${walnutMin} g`,
    },
    realistic,
  ];
  return { meals, totals, split, vegetables, walnuts, checks };
}
