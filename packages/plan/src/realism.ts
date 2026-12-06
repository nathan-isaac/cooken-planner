import realismJson from "../data/realism.json";
import type { Meal, MealRow, MealTemplate } from "./fit.ts";
import { macroGroup } from "./groups.ts";
import { TARGETS } from "./targets.ts";
import {
  lookup,
  nutrientsOf,
  type Ingredient,
  type IngredientGroup,
  type IngredientTable,
  type IngredientTag,
  type Portion,
} from "./nutrition.ts";

/** The job an ingredient does in a meal: a shake's liquid, a plate's grain, a pinch of flavour. */
export type Role =
  | "liquid"
  | "broth"
  | "protein"
  | "legume"
  | "grain"
  | "veg"
  | "fruit"
  | "seed"
  | "fat"
  | "flavour";

/** What kind of meal a template is; each kind has its own caps (data/realism.json). */
export type MealKind = keyof typeof realismJson.kinds;

/** Grams a row may take, and the grams it is drawn toward (its recipe amount). */
export interface Bounds {
  min: number;
  max: number;
  grams: number;
}

interface RoleRule {
  /** How a swap matches amounts: same grams (a liquid for a liquid) or same main macro. */
  match: "grams" | "macro";
  /**
   * How hard a re-fit holds the row to the whole dish scaled (1 = a flex row
   * that absorbs slack; liquid, vegetables and flavour are stiff).
   */
  stiffness: number;
  /** Bounds for a row of this role the user added; none means it keeps its grams. */
  added?: Bounds;
}

/** A meal kind's caps in a day of so many meals, used by the realism gate and as soft rows in the fit. */
export interface MealCaps {
  /** The meal that absorbs the day's slack in its flex rows; a set meal (a shake) scales as a whole. */
  flexible: boolean;
  maxGrams: number;
  /** A shake's liquid: at least this many grams and this share of the meal's weight. */
  liquid?: { min: number; share: number };
  /** How a meal without a kind (a pasted one) is known to be of this kind: this role's share of its grams. */
  recognise?: { role: Role; share: number };
  proteinMin: number;
  /** Share of the day's kcal one meal may have. */
  kcalShare: { min: number; max: number };
}

/** Foods picked by a tag, a food group or a usual role, and what to call them. */
export interface Foods {
  tag?: IngredientTag;
  group?: IngredientGroup;
  role?: Role;
  label: string;
}

/**
 * In a meal with both, the grams of `part` are `min` to `max` times the grams
 * of `of` (rice to beans); with no `min`, only a most (protein powder to its liquid).
 */
export interface RatioRule {
  part: Foods;
  of: Foods;
  min?: number;
  max: number;
}

/** A ratio's band in whole percent, "25-33%", or with no least "<most> 20%" ("at most", "over"). */
export function bandText(rule: RatioRule, most: string): string {
  const { lo, hi } = bandOf(rule);
  const pc = (n: number) => Math.round(n * 100);
  return lo > 0 ? `${pc(lo)}-${pc(hi)}%` : `${most} ${pc(hi)}%`;
}

/** A ratio's band as factors: `part` is lo-hi times `of`, and `of` ofLo-ofHi times `part`. */
export function bandOf(rule: RatioRule): { lo: number; hi: number; ofLo: number; ofHi: number } {
  const lo = rule.min ?? 0;
  return { lo, hi: rule.max, ofLo: 1 / rule.max, ofHi: lo > 0 ? 1 / lo : Infinity };
}

const DATA = realismJson as {
  roles: Record<Role, RoleRule>;
  byGroup: Record<IngredientGroup, Role>;
  /** Caps by kind; kcalShare is relative to an even share of the day (1 / meals). */
  kinds: Record<MealKind, MealCaps>;
  /** The least stiffness of any row in a set meal. */
  setMealStiffness: number;
  ratios: RatioRule[];
  powder: PowderRule;
};

/**
 * Protein powder is mixed into something (2026-12-05): one of the foods its
 * ratios name (a shake's liquid, yogurt), a shake of at least `shake.min` g;
 * at most `scoops` of its `scoop` unit a meal.
 */
export interface PowderRule {
  part: Foods;
  scoop: string;
  scoops: number;
  shake: Foods & { min: number };
}

/** The protein powder rule as data/realism.json gives it. */
export const POWDER: PowderRule = DATA.powder;

/** A meal's liquid, by each food's usual role (a shake kind's liquid rule). */
const LIQUID: Foods = { role: "liquid", label: "liquid" };

/** Ratios a meal with foods on both sides keeps (rice to beans, protein powder to its liquid or yogurt). */
export const RATIOS: readonly RatioRule[] = DATA.ratios;

const sameFoods = (a: Foods, b: Foods) =>
  a.tag === b.tag && a.group === b.group && a.role === b.role;

/** What protein powder may be mixed into besides a shake's liquid: the other side of its other ratios (yogurt). */
export const POWDER_CARRIERS: readonly Foods[] = RATIOS.filter(
  (r) => sameFoods(r.part, POWDER.part) && !sameFoods(r.of, POWDER.shake),
).map((r) => r.of);

/** The most protein powder of this kind a meal may hold (2 scoops); none for any other food. */
export function powderCap(ingredient: Ingredient): number | undefined {
  if (!isOf(POWDER.part, ingredient)) return undefined;
  const scoop = ingredient.units?.[POWDER.scoop];
  if (!scoop) throw new Error(`${ingredient.id}: protein powder without a ${POWDER.scoop} unit`);
  return POWDER.scoops * scoop;
}

/** Every role a template row may have. */
export const ROLES = Object.keys(DATA.roles) as Role[];

/** Every kind of meal (data/realism.json). */
export const KINDS = Object.keys(DATA.kinds) as MealKind[];

/**
 * A template's caps by its kind (a plate when it has none) in a day of so
 * many meals (each copy of a meal eaten twice counts): its kcal band is
 * around an even share of the day, 40-60% with two meals.
 */
export const capsOf = (template: MealTemplate | undefined, meals: number): MealCaps =>
  kindCaps(template?.kind ?? "plate", meals);

/** A meal kind's caps in a day of so many meals (see capsOf). */
export function kindCaps(kind: MealKind, meals: number): MealCaps {
  const caps = DATA.kinds[kind];
  const { min, max } = caps.kcalShare;
  return { ...caps, kcalShare: { min: min / meals, max: max / meals } };
}

/**
 * The kind of a meal made of these rows: the first kind (in data order) whose
 * role makes up its share of the grams (liquid: a shake, broth: a soup), else a plate.
 */
export function kindOfRows(rows: readonly { role: Role; grams: number }[]): MealKind {
  const total = rows.reduce((s, r) => s + r.grams, 0);
  const share = (role: Role) =>
    rows.filter((r) => r.role === role).reduce((s, r) => s + r.grams, 0) / (total || 1);
  return (
    KINDS.find((k) => {
      const rule = DATA.kinds[k].recognise;
      return rule !== undefined && share(rule.role) >= rule.share;
    }) ?? "plate"
  );
}

/** The grams a row of this role may take when it is not a template's own row; none: it keeps its grams. */
export const roleRange = (role: Role): Bounds | undefined => DATA.roles[role].added;

/** Bounds no higher than 2 scoops for protein powder; as they are for any other food. */
/**
 * A template row's bounds within its food's own range, when it has one (a
 * vegetable swapped into a bigger row: broccoli for 400-1200 g of zucchini);
 * the food's range when they do not meet.
 */
function withinRange(bounds: Bounds, ingredient: Ingredient): Bounds {
  const range = ingredient.range;
  if (!range) return bounds;
  if (bounds.max < range.min || bounds.min > range.max) return range;
  const min = Math.max(bounds.min, range.min);
  const max = Math.min(bounds.max, range.max);
  return { min, max, grams: Math.min(max, Math.max(min, bounds.grams)) };
}

function capped(bounds: Bounds | undefined, ingredient: Ingredient): Bounds | undefined {
  const cap = powderCap(ingredient);
  if (!bounds || cap === undefined) return bounds;
  return {
    min: Math.min(bounds.min, cap),
    max: Math.min(bounds.max, cap),
    grams: Math.min(bounds.grams, cap),
  };
}

/**
 * The grams a row of this food in this role may take when it is not a
 * template's own row; protein powder never over 2 scoops.
 */
export const rangeOf = (ingredient: Ingredient, role: Role): Bounds | undefined =>
  capped(ingredient.range ?? roleRange(role), ingredient);

/** How hard a re-fit holds a row of this role to its dish: flex rows only flex in a flexible meal. */
export const stiffnessOf = (role: Role, template: MealTemplate | undefined): number =>
  DATA.kinds[template?.kind ?? "plate"].flexible
    ? DATA.roles[role].stiffness
    : Math.max(DATA.roles[role].stiffness, DATA.setMealStiffness);

/** An ingredient's usual role: its own, a seasoning's, else its food group's. */
export function roleOf(ingredient: Ingredient): Role {
  if (ingredient.role) return ingredient.role;
  return macroGroup(ingredient) === "seasoning" ? "flavour" : DATA.byGroup[ingredient.group];
}

/**
 * Foods that come whole (eggs, tortillas) keep the count they have, and
 * walnuts are the daily 1/4 cup: never scaled, never suggested.
 */
export const neverScaled = (ingredient: Ingredient) =>
  ingredient.whole !== undefined || (ingredient.tags?.includes("walnut") ?? false);

/** How a food that comes whole is counted: its unit, grams of one, and how many a meal may hold. */
export interface Count {
  unit: string;
  per: number;
  /** The fewest and most the user may pick (the stepper). */
  min: number;
  max: number;
  /** The most the planner itself picks (a pasted meal, a swap): eggs at most 3 a meal, the user's rule. */
  planned: number;
}

/** The count of a food that comes whole (see Ingredient.whole); none for a food weighed in grams. */
export function countOf(ingredient: Ingredient): Count | undefined {
  const unit = ingredient.whole;
  if (!unit) return undefined;
  const per = ingredient.units?.[unit];
  if (!per)
    throw new Error(`${ingredient.id}: comes whole in ${unit}, which is not one of its units`);
  const { range } = ingredient;
  const min = range ? Math.max(1, Math.round(range.min / per)) : 1;
  const max = range ? Math.max(min, Math.round(range.max / per)) : min;
  const rule = ingredient.tags?.includes("egg") ? TARGETS.maxEggsPerMeal : max;
  return { unit, per, min, max, planned: Math.max(min, Math.min(max, rule)) };
}

/** The grams of the whole count nearest these grams, within what the user may pick. */
export const wholeGrams = ({ per, min, max }: Count, grams: number) =>
  Math.min(max, Math.max(min, Math.round(grams / per))) * per;

/** The grams of the whole count nearest these grams that the planner itself would pick (at most 3 eggs). */
export const plannedGrams = (count: Count, grams: number) =>
  wholeGrams({ ...count, max: count.planned }, grams);

/** What a meal row is: its role, how a swap matches it, and its bounds (none: it keeps its grams). */
export interface RowSpec {
  role: Role;
  match: RoleRule["match"];
  bounds?: Bounds;
}

/**
 * A meal row's role and bounds. A row fills its template row by position: it
 * takes that row's role and absolute bounds while its ingredient can do that
 * job (soy milk swapped for whey stays the shake's liquid), within the food's
 * own range when it has one (see withinRange). Otherwise, and for
 * rows the user added, the ingredient's own role and its range (see rangeOf). Never
 * from the row's current grams, so re-fitting cannot drift.
 */
export function rowSpec(
  row: MealRow,
  template: MealTemplate | undefined,
  table: IngredientTable,
): RowSpec {
  const ing = lookup(table, row.ingredient);
  const t = row.templateRow === undefined ? undefined : template?.items[row.templateRow];
  const role =
    t && (t.ingredient === row.ingredient || roleOf(ing) === t.role) ? t.role : roleOf(ing);
  const { match } = DATA.roles[role];
  if (neverScaled(ing)) return { role, match };
  if (role !== t?.role) return { role, match, bounds: rangeOf(ing, role) };
  if (t.fixed || t.min === undefined || t.max === undefined) return { role, match };
  const own = withinRange({ min: t.min, max: t.max, grams: t.grams }, ing);
  return { role, match, bounds: capped(own, ing) };
}

const EPS = 1e-6;

function isOf(foods: Foods, ing: Ingredient): boolean {
  return (
    (foods.tag === undefined || (ing.tags?.includes(foods.tag) ?? false)) &&
    (foods.group === undefined || ing.group === foods.group) &&
    (foods.role === undefined || roleOf(ing) === foods.role)
  );
}

/** A ratio rule as it holds in one meal: its rows on each side, by index. */
export interface RatioLimit {
  kind: "ratio";
  rule: RatioRule;
  part: number[];
  of: number[];
}

/** A meal's rows together at most `max` grams (protein powder's 2 scoops), by index. */
export interface GramLimit {
  kind: "grams";
  rows: number[];
  max: number;
}

/** A limit the fit, snap, fix and swap keep in a meal: a ratio or a most in grams. */
export type MealLimit = RatioLimit | GramLimit;

/** The ratio rules (data/realism.json) a meal of these rows must keep: those with rows on both sides. */
export function ratioLimits(
  rows: readonly { ingredient: string }[],
  table: IngredientTable,
): RatioLimit[] {
  const ings = rows.map((r) => lookup(table, r.ingredient));
  const side = (foods: Foods) => ings.flatMap((ing, i) => (isOf(foods, ing) ? [i] : []));
  return RATIOS.flatMap((rule) => {
    const part = side(rule.part);
    const of = side(rule.of);
    return part.length && of.length ? [{ kind: "ratio" as const, rule, part, of }] : [];
  });
}

/**
 * A meal's protein powder rows and the most they may hold together: 2 scoops
 * of the powder with the smallest; none without powder.
 */
function powderLimit(ings: readonly Ingredient[]): GramLimit | undefined {
  const rows = ings.flatMap((ing, i) => (isOf(POWDER.part, ing) ? [i] : []));
  if (!rows.length) return undefined;
  return { kind: "grams", rows, max: Math.min(...rows.map((i) => powderCap(ings[i]!)!)) };
}

/** Every limit a meal of these rows must keep: its ratios and its powder's 2 scoops. */
export function mealLimits(
  rows: readonly { ingredient: string }[],
  table: IngredientTable,
): MealLimit[] {
  const powder = powderLimit(rows.map((r) => lookup(table, r.ingredient)));
  return [...ratioLimits(rows, table), ...(powder ? [powder] : [])];
}

/** Every row a limit counts. */
export const limitRows = (limit: MealLimit): number[] =>
  limit.kind === "ratio" ? [...limit.part, ...limit.of] : limit.rows;

/**
 * The rows that bound row `index` in a limit: a ratio's other side, or the
 * rows a most in grams adds it to; none when the limit does not count it.
 */
export function otherSide(limit: MealLimit, index: number): number[] | undefined {
  if (limit.kind === "grams")
    return limit.rows.includes(index) ? limit.rows.filter((i) => i !== index) : undefined;
  if (limit.part.includes(index)) return limit.of;
  if (limit.of.includes(index)) return limit.part;
  return undefined;
}

const sumOf = (rows: readonly number[], grams: readonly number[], skip?: number) =>
  rows.reduce((s, i) => (i === skip ? s : s + (grams[i] ?? 0)), 0);

/** Whether a limit holds with the rows at `grams`. */
export function limitHolds(limit: MealLimit, grams: readonly number[]): boolean {
  if (limit.kind === "grams") return sumOf(limit.rows, grams) <= limit.max + EPS;
  const p = sumOf(limit.part, grams);
  const o = sumOf(limit.of, grams);
  const { lo, hi } = bandOf(limit.rule);
  return p >= lo * o - EPS && p <= hi * o + EPS;
}

/** The grams row `index` may take for one limit to hold, every other row at `grams`. */
export function limitRange(
  limit: MealLimit,
  grams: readonly number[],
  index: number,
): { min: number; max: number } {
  const open = { min: -Infinity, max: Infinity };
  if (limit.kind === "grams")
    return limit.rows.includes(index)
      ? { min: -Infinity, max: limit.max - sumOf(limit.rows, grams, index) }
      : open;
  const { part, of, rule } = limit;
  const p = sumOf(part, grams, index);
  const o = sumOf(of, grams, index);
  const { lo, hi, ofLo, ofHi } = bandOf(rule);
  if (part.includes(index)) return { min: lo * o - p, max: hi * o - p };
  if (of.includes(index))
    return { min: ofLo * p - o, max: ofHi === Infinity ? Infinity : ofHi * p - o };
  return open;
}

/** The grams a meal's row may take for every limit of the meal to hold (see mealLimits), the other rows as they are. */
export function ratioRange(
  rows: readonly Portion[],
  index: number,
  table: IngredientTable,
): { min: number; max: number } {
  const grams = rows.map((r) => r.grams);
  return mealLimits(rows, table).reduce(
    (range, limit) => {
      const { min, max } = limitRange(limit, grams, index);
      return { min: Math.max(range.min, min), max: Math.min(range.max, max) };
    },
    { min: 0, max: Infinity },
  );
}

/** One way a meal is not one a person would make. */
export interface Problem {
  rule: "row" | "size" | "liquid" | "protein" | "kcal" | "ratio" | "powder" | "carrier";
  detail: string;
}

/** The result of the realism gate, reported like a daily check. */
export interface Plausibility {
  pass: boolean;
  problems: Problem[];
}

const g = (n: number) => `${Math.round(n)} g`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

function rowProblems(meal: Meal, template: MealTemplate | undefined, table: IngredientTable) {
  return meal.items.flatMap((row): Problem[] => {
    const { bounds } = rowSpec(row, template, table);
    if (!bounds || (row.grams >= bounds.min - EPS && row.grams <= bounds.max + EPS)) return [];
    const { name } = lookup(table, row.ingredient);
    const detail = `${name} ${g(row.grams)}, not ${bounds.min}-${bounds.max} g`;
    return [{ rule: "row", detail }];
  });
}

function ratioProblems(meal: Meal, table: IngredientTable): Problem[] {
  const grams = meal.items.map((p) => p.grams);
  return ratioLimits(meal.items, table).flatMap((limit): Problem[] => {
    if (limitHolds(limit, grams)) return [];
    const { rule, part, of } = limit;
    const p = sumOf(part, grams);
    const o = sumOf(of, grams);
    const detail = `${rule.part.label} ${g(p)} is ${pct(p / o)} of the ${rule.of.label} ${g(o)}, not ${bandText(rule, "over")}`;
    return [{ rule: "ratio", detail }];
  });
}

/**
 * Protein powder over 2 scoops, or with nothing to mix it in: no yogurt and
 * less liquid than a shake (the ratios to each carrier are ratio rules).
 */
function powderProblems(meal: Meal, table: IngredientTable): Problem[] {
  const limit = powderLimit(meal.items.map((p) => lookup(table, p.ingredient)));
  const grams = gramsOf(meal, POWDER.part, table);
  if (!limit || grams <= EPS) return [];
  const problems: Problem[] = [];
  const cap = limit.max;
  const { label } = POWDER.part;
  if (
    !limitHolds(
      limit,
      meal.items.map((p) => p.grams),
    )
  )
    problems.push({
      rule: "powder",
      detail: `${label} ${g(grams)}, over ${POWDER.scoops} scoops (${g(cap)})`,
    });
  const { shake } = POWDER;
  const wet = gramsOf(meal, shake, table);
  const or = POWDER_CARRIERS.map((c) => c.label).join(" or ");
  if (POWDER_CARRIERS.every((c) => gramsOf(meal, c, table) <= EPS) && wet < shake.min - EPS)
    problems.push({
      rule: "carrier",
      detail:
        wet > EPS
          ? `${label} ${g(grams)} in ${g(wet)} ${shake.label}, needs ${shake.min} g or ${or}`
          : `${label} ${g(grams)} with nothing to mix it in (${shake.min} g ${shake.label} or ${or})`,
    });
  return problems;
}

/** The grams of a meal's rows of these foods. */
const gramsOf = (meal: Meal, foods: Foods, table: IngredientTable) =>
  meal.items.reduce((s, p) => (isOf(foods, lookup(table, p.ingredient)) ? s + p.grams : s), 0);

function sizeProblems(meal: Meal, kind: MealKind, table: IngredientTable): Problem[] {
  const { maxGrams, liquid } = DATA.kinds[kind];
  const total = meal.items.reduce((s, p) => s + p.grams, 0);
  const problems: Problem[] = [];
  if (total > maxGrams + EPS)
    problems.push({ rule: "size", detail: `${g(total)} in all, over ${maxGrams} g for a ${kind}` });
  if (!liquid) return problems;
  const wet = gramsOf(meal, LIQUID, table);
  if (wet < liquid.min - EPS || wet < liquid.share * total - EPS)
    problems.push({
      rule: "liquid",
      detail: `${g(wet)} liquid (${pct(total ? wet / total : 0)}), needs ${liquid.min} g and ${pct(liquid.share)}`,
    });
  return problems;
}

/** The day a meal is part of: its kcal and how many meals it has (each copy counts). */
export interface DayShare {
  kcal: number;
  meals: number;
}

function energyProblems(
  meal: Meal,
  template: MealTemplate | undefined,
  table: IngredientTable,
  day: DayShare | undefined,
): Problem[] {
  const { proteinMin, kcalShare } = capsOf(template, day?.meals ?? 1);
  const totals = nutrientsOf(meal.items, table);
  const problems: Problem[] = [];
  if (totals.protein < proteinMin - EPS)
    problems.push({
      rule: "protein",
      detail: `${g(totals.protein)} protein, under ${proteinMin} g`,
    });
  const share = day?.kcal ? totals.kcal / day.kcal : undefined;
  if (share !== undefined && (share < kcalShare.min - EPS || share > kcalShare.max + EPS))
    problems.push({
      rule: "kcal",
      detail: `${pct(share)} of the day's kcal, not ${pct(kcalShare.min)}-${pct(kcalShare.max)}`,
    });
  return problems;
}

/**
 * The realism gate: is this a meal a person would make? Every row within its
 * bounds, every ratio kept (rice to beans), the meal within its kind's size
 * cap (a shake: enough liquid, by grams and by share), enough protein, and,
 * given its day, its share of the day's kcal within its kind's band. Pure;
 * caps are data (data/realism.json).
 */
export function plausible(
  meal: Meal,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  day?: DayShare,
): Plausibility {
  const template = templates.find((t) => t.id === meal.template);
  const kind = template?.kind ?? "plate";
  const problems = [
    ...rowProblems(meal, template, table),
    ...ratioProblems(meal, table),
    ...powderProblems(meal, table),
    ...sizeProblems(meal, kind, table),
    ...energyProblems(meal, template, table, day),
  ];
  return { pass: problems.length === 0, problems };
}
