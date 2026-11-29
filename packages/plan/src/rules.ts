import {
  add,
  eggCount,
  gramsInGroup,
  gramsTagged,
  macroSplit,
  nutrientsOf,
  ZERO,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
  type Portion,
} from "./nutrition.ts";
import { TARGETS } from "./targets.ts";
import { DAY_NAMES, DAYS, SLOTS, type Day, type Meal, type Slot, type Week } from "./week.ts";

export interface Check {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface MealReport {
  totals: Nutrients;
  split: MacroSplit;
  eggs: number;
}

export interface DayReport {
  meals: Record<Slot, MealReport | null>;
  totals: Nutrients;
  split: MacroSplit;
  vegetables: number;
  walnuts: number;
  checks: Check[];
}

export interface WeekReport {
  days: Record<Day, DayReport>;
  rules: Check[];
}

const MACROS = ["protein", "carbs", "fat"] as const;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (d: Day) => DAY_NAMES[d].slice(0, 3);

export function walnutTarget(table: IngredientTable): number {
  for (const ing of table.values()) {
    const cup = ing.tags?.includes("walnut") ? ing.units?.cup : undefined;
    if (cup) return cup * TARGETS.walnutsCups;
  }
  return TARGETS.walnutsFallbackGrams;
}

export function evaluateMeal(meal: Meal, table: IngredientTable): MealReport {
  const totals = nutrientsOf(meal.items, table);
  return { totals, split: macroSplit(totals), eggs: eggCount(meal.items, table) };
}

function dayItems(week: Week, day: Day): Portion[] {
  return SLOTS.flatMap((slot) => week[day][slot]?.items ?? []);
}

function evaluateDay(week: Week, day: Day, table: IngredientTable): DayReport {
  const plan = week[day];
  const meals = {} as Record<Slot, MealReport | null>;
  let totals = ZERO;
  for (const slot of SLOTS) {
    const meal = plan[slot];
    meals[slot] = meal ? evaluateMeal(meal, table) : null;
    if (meals[slot]) totals = add(totals, meals[slot].totals);
  }
  const items = dayItems(week, day);
  const split = macroSplit(totals);
  const vegetables = gramsInGroup(items, table, "vegetable");
  const walnuts = gramsTagged(items, table, "walnut");
  const walnutMin = walnutTarget(table);
  const { kcal } = TARGETS;
  const macroOff = MACROS.map((m) => Math.abs(split[m] - TARGETS.macros[m]));

  const checks: Check[] = [
    {
      id: "kcal",
      label: `${kcal.min}-${kcal.max} kcal`,
      pass: totals.kcal >= kcal.min && totals.kcal <= kcal.max,
      detail: `${Math.round(totals.kcal)} kcal`,
    },
    {
      id: "macros",
      label: "30/30/40 P/C/F",
      pass: macroOff.every((off) => off <= TARGETS.macroTolerance),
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
      // Half a gram of slack: grams are entered as whole numbers.
      pass: walnuts >= walnutMin - 0.5,
      detail: `${Math.round(walnuts)} of ${Math.round(walnutMin)} g`,
    },
  ];
  return { meals, totals, split, vegetables, walnuts, checks };
}

function sameMeals(week: Week, days: Record<Day, DayReport>, slot: Slot): Check {
  const label = `All ${slot === "breakfast" ? "breakfasts" : "lunches"} same kcal and ratio`;
  const reports = DAYS.flatMap((d) => days[d].meals[slot] ?? []);
  const filled = DAYS.filter((d) => week[d][slot]).length;
  if (reports.length === 0)
    return { id: `same-${slot}`, label, pass: false, detail: "none planned" };
  const kcals = reports.map((r) => r.totals.kcal);
  const kcalSpread = Math.max(...kcals) - Math.min(...kcals);
  const macroSpread = Math.max(
    ...MACROS.map((m) => {
      const v = reports.map((r) => r.split[m]);
      return Math.max(...v) - Math.min(...v);
    }),
  );
  return {
    id: `same-${slot}`,
    label,
    pass:
      filled === DAYS.length &&
      kcalSpread <= TARGETS.sameMealKcalSpread &&
      macroSpread <= TARGETS.sameMealMacroSpread,
    detail: `kcal spread ${Math.round(kcalSpread)}, ratio spread ${Math.round(macroSpread * 100)} pts`,
  };
}

function onceOn(
  week: Week,
  table: IngredientTable,
  tag: "chicken" | "fish",
  allowed: readonly Day[],
  label: string,
): Check {
  const meals = DAYS.flatMap((day) =>
    SLOTS.flatMap((slot) => {
      const meal = week[day][slot];
      return meal && gramsTagged(meal.items, table, tag) > 0 ? [day] : [];
    }),
  );
  const only = meals[0];
  return {
    id: `${tag}-once`,
    label,
    pass: meals.length === 1 && only !== undefined && allowed.includes(only),
    detail: meals.length === 0 ? "not planned" : `on ${meals.map(short).join(", ")}`,
  };
}

export function evaluateWeek(week: Week, table: IngredientTable): WeekReport {
  const days = {} as Record<Day, DayReport>;
  for (const day of DAYS) days[day] = evaluateDay(week, day, table);

  const daily = (id: string, label: string): Check => {
    const failing = DAYS.filter((d) => !days[d].checks.find((c) => c.id === id)?.pass);
    return {
      id: `daily-${id}`,
      label,
      pass: failing.length === 0,
      detail: failing.length === 0 ? "every day" : `misses ${failing.map(short).join(", ")}`,
    };
  };

  const missing = DAYS.flatMap((d) =>
    SLOTS.filter((s) => !week[d][s]).map((s) => `${short(d)} ${s}`),
  );
  const shake = week[TARGETS.shakeDay].breakfast;
  const eggDaysMissing = TARGETS.eggDays.filter((d) => eggCount(dayItems(week, d), table) < 1);
  const overEgged = DAYS.flatMap((d) =>
    SLOTS.filter((s) => (days[d].meals[s]?.eggs ?? 0) > TARGETS.maxEggsPerMeal + 1e-9).map(
      (s) => `${short(d)} ${s}`,
    ),
  );

  const rules: Check[] = [
    {
      id: "two-meals",
      label: "Breakfast and lunch every day",
      pass: missing.length === 0,
      detail: missing.length === 0 ? "14 of 14 planned" : `${missing.length} open`,
    },
    daily("kcal", `${TARGETS.kcal.min}-${TARGETS.kcal.max} kcal a day`),
    daily("macros", "30% protein / 30% carbs / 40% fat a day"),
    daily("fiber-veg", "≥ 40 g fiber or 1 lb vegetables a day"),
    daily("walnuts", "1/4 cup walnuts a day"),
    {
      id: "wed-shake",
      label: "Wednesday breakfast is a protein shake",
      pass: shake?.tags?.includes("shake") ?? false,
      detail: shake ? shake.name : "not planned",
    },
    {
      id: "egg-days",
      label: "Eggs on Mon, Tue, Thu, Fri",
      pass: eggDaysMissing.length === 0,
      detail:
        eggDaysMissing.length === 0
          ? "all four"
          : `none on ${eggDaysMissing.map(short).join(", ")}`,
    },
    {
      id: "egg-max",
      label: "At most 3 eggs per meal",
      pass: overEgged.length === 0,
      detail: overEgged.length === 0 ? "never more than 3" : `over on ${overEgged.join(", ")}`,
    },
    onceOn(week, table, "chicken", TARGETS.chickenDays, "Chicken once, on Wed, Thu or Fri"),
    onceOn(week, table, "fish", TARGETS.fishDays, "Fish once, on Wed, Thu or Fri"),
    sameMeals(week, days, "breakfast"),
    sameMeals(week, days, "lunch"),
  ];
  return { days, rules };
}
