import { fitMeal, type MealTarget, type MealTemplate } from "./fit.ts";
import { gramsTagged, type IngredientTable, type IngredientTag } from "./nutrition.ts";
import { evaluateWeek } from "./rules.ts";
import { TARGETS } from "./targets.ts";
import { DAYS, emptyWeek, type Day, type Slot, type Week } from "./week.ts";

/** Daily target: middle of the kcal range at the target macro split. */
export const DAY_TARGET: MealTarget = {
  kcal: (TARGETS.kcal.min + TARGETS.kcal.max) / 2,
  split: { ...TARGETS.macros },
};

/**
 * Breakfasts and lunches each have one fixed target (all breakfasts equal, all
 * lunches equal). Pick the breakfast; lunch is whatever completes the day.
 */
export function slotTargets(
  breakfast: MealTarget,
  day: MealTarget = DAY_TARGET,
): Record<Slot, MealTarget> {
  const lunchKcal = day.kcal - breakfast.kcal;
  const share = (m: keyof MealTarget["split"]) =>
    (day.kcal * day.split[m] - breakfast.kcal * breakfast.split[m]) / lunchKcal;
  const lunch: MealTarget = {
    kcal: lunchKcal,
    split: { protein: share("protein"), carbs: share("carbs"), fat: share("fat") },
  };
  return { breakfast, lunch };
}

/** Breakfast a bit lighter and lower in carbs; lunch (beans and a grain) carries the carbs. */
export const DEFAULT_SLOT_TARGETS = slotTargets({
  kcal: 750,
  split: { protein: 0.27, carbs: 0.23, fat: 0.5 },
});
// Lunch carries the fiber (beans); egg breakfasts carry vegetables instead, and
// the other breakfasts bring their own fiber (chia, flax, berries).
DEFAULT_SLOT_TARGETS.lunch.fiber = 32;

function has(template: MealTemplate, table: IngredientTable, tag: IngredientTag): boolean {
  return gramsTagged(template.items, table, tag) > 0;
}

function pick<T>(list: readonly T[], index: number, what: string): T {
  const item = list[index % list.length];
  if (item === undefined) throw new Error(`no ${what} template to choose from`);
  return item;
}

/** How many rotations auto-fill tries before giving up on a fully passing week. */
const MAX_TRIES = 64;

export interface AutoFill {
  week: Week;
  /** The rotation that produced the week; pass variant + 1 for the next different week. */
  variant: number;
}

/**
 * The first week, from rotation `variant` on, that passes every weekly rule.
 * Each rotation is built to follow the rules (shake on the shake day, egg
 * breakfasts on egg days, one chicken and one fish lunch on allowed days, every
 * meal fitted to its slot target); the check catches the daily fiber or
 * vegetable goal, which depends on how breakfast and lunch pair up.
 */
export function autoFillWeek(
  templates: readonly MealTemplate[],
  table: IngredientTable,
  targets: Record<Slot, MealTarget> = DEFAULT_SLOT_TARGETS,
  variant = 0,
): AutoFill {
  for (let v = variant; v < variant + MAX_TRIES; v++) {
    const week = buildWeek(templates, table, targets, v);
    if (evaluateWeek(week, table).rules.every((r) => r.pass)) return { week, variant: v };
  }
  return { week: buildWeek(templates, table, targets, variant), variant };
}

function buildWeek(
  templates: readonly MealTemplate[],
  table: IngredientTable,
  targets: Record<Slot, MealTarget>,
  variant: number,
): Week {
  const breakfasts = templates.filter((t) => t.slot === "breakfast");
  const lunches = templates.filter((t) => t.slot === "lunch");
  const shakes = breakfasts.filter((t) => t.tags?.includes("shake"));
  const eggy = breakfasts.filter((t) => !t.tags?.includes("shake") && has(t, table, "egg"));
  const plainBreakfasts = breakfasts.filter(
    (t) => !t.tags?.includes("shake") && !has(t, table, "egg"),
  );
  const chicken = lunches.filter((t) => has(t, table, "chicken") && !has(t, table, "fish"));
  const fish = lunches.filter((t) => has(t, table, "fish") && !has(t, table, "chicken"));
  const plainLunches = lunches.filter((t) => !has(t, table, "chicken") && !has(t, table, "fish"));

  // Chicken and fish on two different allowed days, rotating with the variant.
  const chickenDay = pick(TARGETS.chickenDays, variant, "chicken day");
  const fishDays = TARGETS.fishDays.filter((d) => d !== chickenDay);
  const fishDay = pick(fishDays, variant, "fish day");

  const week = emptyWeek();
  // Step each rotation by a full week's use of each list, so the next week looks new.
  let egg = variant * TARGETS.eggDays.length;
  let plainB = variant * 2;
  let plainL = variant * 4;
  for (const day of DAYS) {
    const breakfast: MealTemplate =
      day === TARGETS.shakeDay
        ? pick(shakes, variant, "shake")
        : (TARGETS.eggDays as readonly Day[]).includes(day)
          ? pick(eggy, egg++, "egg breakfast")
          : pick(plainBreakfasts, plainB++, "breakfast");
    const lunch: MealTemplate =
      day === chickenDay
        ? pick(chicken, variant, "chicken lunch")
        : day === fishDay
          ? pick(fish, variant, "fish lunch")
          : pick(plainLunches, plainL++, "lunch");
    week[day] = {
      breakfast: fitMeal(breakfast, targets.breakfast, table),
      lunch: fitMeal(lunch, targets.lunch, table),
    };
  }
  return week;
}
