import realismJson from "../data/realism.json";
import type { Meal, MealRow, MealTemplate } from "./fit.ts";
import { macroGroup } from "./groups.ts";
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
 * of `of` (rice to beans); a `min` of 0 is only a most (protein powder to its liquid).
 */
export interface RatioRule {
  part: Foods;
  of: Foods;
  min: number;
  max: number;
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
 * Protein powder is mixed into something (2026-12-05): a shake of at least
 * `liquid.min` g with `liquid.per` g of liquid for each gram, or yogurt with
 * `yogurt.per` g for each gram; at most `scoops` of its `scoop` unit a meal.
 */
export interface PowderRule {
  part: Foods;
  scoop: string;
  scoops: number;
  liquid: { min: number; per: number; label: string };
  yogurt: { tag: IngredientTag; per: number; label: string };
}

/** The protein powder rule as data/realism.json gives it. */
export const POWDER: PowderRule = DATA.powder;
const LIQUID: Foods = { role: "liquid", label: POWDER.liquid.label };
const YOGURT: Foods = { tag: POWDER.yogurt.tag, label: POWDER.yogurt.label };

/**
 * Ratios a meal with foods on both sides keeps: data/realism.json's (rice to
 * beans), then protein powder at most a fifth of its liquid and a quarter of its yogurt.
 */
export const RATIOS: readonly RatioRule[] = [
  ...DATA.ratios,
  { part: POWDER.part, of: LIQUID, min: 0, max: 1 / POWDER.liquid.per },
  { part: POWDER.part, of: YOGURT, min: 0, max: 1 / POWDER.yogurt.per },
];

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

/**
 * The grams a row of this food in this role may take when it is not a
 * template's own row; protein powder never over 2 scoops.
 */
export function rangeOf(ingredient: Ingredient, role: Role): Bounds | undefined {
  const range = ingredient.range ?? roleRange(role);
  const cap = powderCap(ingredient);
  if (!range || cap === undefined) return range;
  return {
    min: Math.min(range.min, cap),
    max: Math.min(range.max, cap),
    grams: Math.min(range.grams, cap),
  };
}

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
  min: number;
  max: number;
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
  return { unit, per, min, max };
}

/** The grams of the whole count nearest these grams, within the count's bounds. */
export const wholeGrams = ({ per, min, max }: Count, grams: number) =>
  Math.min(max, Math.max(min, Math.round(grams / per))) * per;

/** What a meal row is: its role, how a swap matches it, and its bounds (none: it keeps its grams). */
export interface RowSpec {
  role: Role;
  match: RoleRule["match"];
  bounds?: Bounds;
}

/**
 * A meal row's role and bounds. A row fills its template row by position: it
 * takes that row's role and absolute bounds while its ingredient can do that
 * job (soy milk swapped for whey stays the shake's liquid). Otherwise, and for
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
  return { role, match, bounds: { min: t.min, max: t.max, grams: t.grams } };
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
  rule: RatioRule;
  part: number[];
  of: number[];
}

/** The ratio rules (data/realism.json) a meal of these rows must keep: those with rows on both sides. */
export function ratioLimits(
  rows: readonly { ingredient: string }[],
  table: IngredientTable,
): RatioLimit[] {
  return RATIOS.flatMap((rule) => {
    const side = (foods: Foods) =>
      rows.flatMap((r, i) => (isOf(foods, lookup(table, r.ingredient)) ? [i] : []));
    const part = side(rule.part);
    const of = side(rule.of);
    return part.length && of.length ? [{ rule, part, of }] : [];
  });
}

const sumOf = (rows: readonly number[], grams: readonly number[], skip?: number) =>
  rows.reduce((s, i) => (i === skip ? s : s + (grams[i] ?? 0)), 0);

/** Whether a limit holds with the rows at `grams`. */
export function limitHolds({ rule, part, of }: RatioLimit, grams: readonly number[]): boolean {
  const p = sumOf(part, grams);
  const o = sumOf(of, grams);
  return p >= rule.min * o - EPS && p <= rule.max * o + EPS;
}

/** The grams row `index` may take for one limit to hold, every other row at `grams`. */
export function limitRange(
  { rule, part, of }: RatioLimit,
  grams: readonly number[],
  index: number,
): { min: number; max: number } {
  const p = sumOf(part, grams, index);
  const o = sumOf(of, grams, index);
  if (part.includes(index)) return { min: rule.min * o - p, max: rule.max * o - p };
  if (of.includes(index))
    return { min: p / rule.max - o, max: rule.min > 0 ? p / rule.min - o : Infinity };
  return { min: -Infinity, max: Infinity };
}

/** The grams a meal's row may take for every ratio of the meal to hold, the other rows as they are. */
export function ratioRange(
  rows: readonly Portion[],
  index: number,
  table: IngredientTable,
): { min: number; max: number } {
  const grams = rows.map((r) => r.grams);
  return ratioLimits(rows, table).reduce(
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
    const band =
      rule.min > 0 ? `${Math.round(rule.min * 100)}-${pct(rule.max)}` : `over ${pct(rule.max)}`;
    const detail = `${rule.part.label} ${g(p)} is ${pct(p / o)} of the ${rule.of.label} ${g(o)}, not ${band}`;
    return [{ rule: "ratio", detail }];
  });
}

/**
 * Protein powder over 2 scoops, or with nothing to mix it in: no yogurt and
 * less liquid than a shake (the ratios to each carrier are ratio rules).
 */
function powderProblems(meal: Meal, table: IngredientTable): Problem[] {
  const rows = meal.items.map((p) => ({ ...p, ing: lookup(table, p.ingredient) }));
  const powder = rows.filter((r) => isOf(POWDER.part, r.ing));
  const grams = powder.reduce((s, r) => s + r.grams, 0);
  if (grams <= EPS) return [];
  const problems: Problem[] = [];
  const cap = Math.min(...powder.map((r) => powderCap(r.ing)!));
  const label = POWDER.part.label;
  if (grams > cap + EPS)
    problems.push({
      rule: "powder",
      detail: `${label} ${g(grams)}, over ${POWDER.scoops} scoops (${g(cap)})`,
    });
  const of = (foods: Foods) =>
    rows.filter((r) => isOf(foods, r.ing)).reduce((s, r) => s + r.grams, 0);
  const wet = of(LIQUID);
  if (of(YOGURT) <= EPS && wet < POWDER.liquid.min - EPS)
    problems.push({
      rule: "carrier",
      detail:
        wet > EPS
          ? `${label} ${g(grams)} in ${g(wet)} ${POWDER.liquid.label}, needs ${POWDER.liquid.min} g or ${POWDER.yogurt.label}`
          : `${label} ${g(grams)} with nothing to mix it in (${POWDER.liquid.min} g ${POWDER.liquid.label} or ${POWDER.yogurt.label})`,
    });
  return problems;
}

function sizeProblems(meal: Meal, kind: MealKind, table: IngredientTable): Problem[] {
  const { maxGrams, liquid } = DATA.kinds[kind];
  const total = meal.items.reduce((s, p) => s + p.grams, 0);
  const problems: Problem[] = [];
  if (total > maxGrams + EPS)
    problems.push({ rule: "size", detail: `${g(total)} in all, over ${maxGrams} g for a ${kind}` });
  if (!liquid) return problems;
  const wet = meal.items
    .filter((p) => roleOf(lookup(table, p.ingredient)) === "liquid")
    .reduce((s, p) => s + p.grams, 0);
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
