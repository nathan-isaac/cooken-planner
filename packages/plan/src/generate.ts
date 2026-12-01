import {
  DAY_TARGET,
  evaluateDay,
  isLinked,
  mealCount,
  mealIn,
  owners,
  templatesOf,
  walnutTarget,
  withTemplate,
  type Check,
  type Day,
  type OwnMeal,
} from "./day.ts";
import {
  fitItems,
  fixedItems,
  MAIN_SLOTS,
  SLOTS,
  solve,
  type FitMeal,
  type FitTarget,
  type MealRow,
  type MealTemplate,
  type Slot,
} from "./fit.ts";
import { gramsTagged, lookup, MACROS, type IngredientTable } from "./nutrition.ts";
import { capsOf } from "./realism.ts";
import { TARGETS } from "./targets.ts";

const isWalnut = (p: MealRow, table: IngredientTable) =>
  lookup(table, p.ingredient).tags?.includes("walnut") ?? false;

/**
 * The day's 1/4 cup of walnuts, split over the meals that carry them: what
 * locked meals hold counts first, the rest is shared evenly by every copy of
 * an unlocked meal with walnuts (two linked shakes: 14.5 g each). With none
 * there, they go into the first unlocked meal.
 */
function placeWalnuts(day: Day, table: IngredientTable): Day {
  const all = owners(day);
  const nuts = (m: OwnMeal) => gramsTagged(m.items, table, "walnut");
  const held = all.filter((p) => p.meal.locked).reduce((g, p) => g + nuts(p.meal) * p.count, 0);
  const left = Math.max(0, walnutTarget(table) - held);
  const carriers = all.filter(
    (p) => !p.meal.locked && p.meal.items.some((r) => isWalnut(r, table)),
  );
  const copies = carriers.reduce((n, p) => n + p.count, 0);
  const walnut = [...table.values()].find((i) => i.tags?.includes("walnut"));
  const first = all.find((p) => !p.meal.locked);
  if (copies === 0 && (!left || !walnut || !first)) return day;

  const placed = new Map<Slot, MealRow[]>();
  for (const { meal } of carriers) {
    const rows = meal.items.filter((r) => isWalnut(r, table)).length;
    const each = left / copies / rows;
    placed.set(
      meal.slot,
      meal.items.map((r) => (isWalnut(r, table) ? { ...r, grams: each } : r)),
    );
  }
  if (copies === 0 && first && walnut)
    placed.set(first.meal.slot, [
      ...first.meal.items,
      { ingredient: walnut.id, grams: left / first.count },
    ]);
  const meals = day.meals.map((m) => {
    const items = isLinked(m) ? undefined : placed.get(m.slot);
    return items ? { ...m, items } : m;
  });
  return { ...day, meals };
}

/** Each own meal as a fit: locked ones fixed, the rest with their bounds and caps. */
function fitParts(day: Day, templates: readonly MealTemplate[], table: IngredientTable) {
  const n = mealCount(day);
  return owners(day).map(({ meal, count }) => {
    const template = templates.find((t) => t.id === meal.template);
    const fit: FitMeal = meal.locked
      ? { items: fixedItems(meal), count }
      : { items: fitItems(meal, template, table), caps: capsOf(template, n), count };
    return { meal, fit };
  });
}

/**
 * What to aim for, in order: 40 g fiber, else 1 lb of vegetables (a little over
 * either, as the floors are soft and grams get rounded) unless the vegetables
 * already carry the day; each with the meals' caps, then with them softened, as
 * the day's targets come first.
 */
function aims(fits: readonly FitMeal[], table: IngredientTable): FitTarget[] {
  const vegFloor = fits.reduce(
    (sum, f) =>
      sum +
      f.count *
        f.items.reduce(
          (s, i) => s + (table.get(i.ingredient)?.group === "vegetable" ? i.min : 0),
          0,
        ),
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
 * A meal eaten twice (linked) has one set of grams counted twice. Each unlocked
 * meal stays close to its recipe from the meal list and within its caps where
 * the day allows; the realism check reports any cap it misses.
 */
export function balanceDay(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  const nuts = placeWalnuts(day, table);
  const parts = fitParts(nuts, templatesOf(nuts, templates), table);
  const fits = parts.map((p) => p.fit);
  if (fits.every((f) => f.items.every((i) => i.min === i.max))) return nuts;

  const fitted = (target: FitTarget): Day => {
    const grams = solve(fits, target, table);
    const fresh = new Map(
      parts.map(({ meal }, j) => {
        const own = grams[j] ?? [];
        return [meal.slot, meal.items.map((p, i) => ({ ...p, grams: own[i] ?? p.grams }))];
      }),
    );
    const meals = nuts.meals.map((m) => {
      const items = isLinked(m) ? undefined : fresh.get(m.slot);
      return items ? { ...m, items } : m;
    });
    return { ...nuts, meals };
  };
  let first: Day | undefined;
  for (const aim of aims(fits, table)) {
    const next = fitted(aim);
    if (meetsDay(next, templates, table)) return next;
    first ??= next;
  }
  return first ?? nuts;
}

/** How hard the caps pull when the day cannot be hit with them at full weight. */
const SOFT_CAPS = 0.1;
const DAY_CHECKS: readonly Check["id"][] = ["kcal", "macros", "fiber-veg"];

const meetsDay = (day: Day, templates: readonly MealTemplate[], table: IngredientTable) =>
  evaluateDay(day, templates, table).checks.every((c) => c.pass || !DAY_CHECKS.includes(c.id));

/** Lower is better: failed checks first, then how far the day is from the targets. */
function score(day: Day, templates: readonly MealTemplate[], table: IngredientTable): number {
  const report = evaluateDay(day, templates, table);
  const failed = report.checks.filter((c) => !c.pass).length;
  const off =
    Math.abs(report.totals.kcal - DAY_TARGET.kcal) / DAY_TARGET.kcal +
    MACROS.reduce((s, m) => s + Math.abs(report.split[m] - DAY_TARGET.split[m]), 0);
  return failed * 1000 + off;
}

export interface Option {
  template: MealTemplate;
  /** The whole day, balanced with this meal in the slot. */
  day: Day;
}

/** The meals a slot may take: its own list, or any meal for the third meal. */
const choicesFor = (slot: Slot, templates: readonly MealTemplate[]) =>
  templates.filter((t) => slot === "extra" || t.slot === slot);

/**
 * Every meal on the list for a slot, each with the day balanced around it,
 * best fit first. The other meals stay as planned (refitted unless locked).
 */
export function options(
  slot: Slot,
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Option[] {
  return choicesFor(slot, templatesOf(day, templates))
    .map((template) => {
      const next = balanceDay(withTemplate(day, slot, template), templates, table);
      return { template, day: next, score: score(next, templates, table) };
    })
    .sort((a, b) => a.score - b.score)
    .map(({ template, day }) => ({ template, day }));
}

/** Put a meal from the list in a slot and balance the day around it. */
export function chooseMeal(
  slot: Slot,
  template: MealTemplate,
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  const picked = fill(withTemplate(day, slot, template), MAIN_SLOTS, templates, table);
  return balanceDay(picked, templates, table);
}

/** The next-best meal for a slot after the one planned there now. */
export function swapMeal(
  slot: Slot,
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  const ranked = options(slot, day, templates, table);
  const current = ranked.findIndex((o) => o.template.id === mealIn(day, slot)?.template);
  return ranked[(current + 1) % ranked.length]?.day ?? day;
}

/** Fill the given slots that have no meal yet with their best-fitting meal. */
function fill(
  day: Day,
  slots: readonly Slot[],
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  let next = day;
  for (const slot of slots) {
    if (next.meals.some((m) => m.slot === slot)) continue;
    // With nothing planned yet, start from the first meal on the list.
    const first = choicesFor(slot, templatesOf(next, templates))[0];
    if (next.meals.length === 0 && first) next = withTemplate(next, slot, first);
    else next = options(slot, next, templates, table)[0]?.day ?? next;
  }
  return next;
}

/** Generate the rest of the day: fill missing main meals, then balance everything not locked. */
export function generateDay(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  return balanceDay(fill(day, MAIN_SLOTS, templates, table), templates, table);
}

/** Add a meal at an empty slot (the third meal): the best-fitting one, the day balanced around it. */
export function addMeal(
  slot: Slot,
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Day {
  return balanceDay(fill(day, [slot], templates, table), templates, table);
}

/**
 * A different day: locked meals (and their copies) stay, the first open slot
 * gets a random meal other than the one there now, and the rest of the day
 * (the third meal too, when there is one) is filled and fitted around it.
 */
export function newDay(day: Day, templates: readonly MealTemplate[], table: IngredientTable): Day {
  const main: readonly Slot[] = MAIN_SLOTS;
  const slots = SLOTS.filter((s) => main.includes(s) || day.meals.some((m) => m.slot === s));
  const slot = slots.find((s) => !mealIn(day, s)?.locked);
  if (!slot) return day;
  const kept: Day = { ...day, meals: day.meals.filter((m) => mealIn(day, m.slot)?.locked) };
  const choices = choicesFor(slot, templatesOf(day, templates)).filter(
    (t) => t.id !== mealIn(day, slot)?.template,
  );
  const pick = choices[Math.floor(Math.random() * choices.length)];
  const next = pick ? withTemplate(kept, slot, pick) : kept;
  return balanceDay(fill(next, slots, templates, table), templates, table);
}
