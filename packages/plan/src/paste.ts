import {
  AD_HOC,
  DAY_TARGET,
  dayTotals,
  evaluateDay,
  isLinked,
  mealCount,
  mealIn,
  planned,
  templatesOf,
  walnutTarget,
  withTemplate,
  type Day,
} from "./day.ts";
import {
  listsFor,
  SLOT_NAME,
  type MainSlot,
  type MealTemplate,
  type Slot,
  type TemplateItem,
} from "./fit.ts";
import { balanceDay } from "./generate.ts";
import {
  ATWATER,
  MACROS,
  nutrientsOf,
  scale,
  add,
  ZERO,
  type Ingredient,
  type IngredientTable,
  type Nutrients,
} from "./nutrition.ts";
import { isObject } from "./json.ts";
import { snapDay } from "./portions.ts";
import {
  capsOf,
  KINDS,
  kindCaps,
  kindOfRows,
  neverScaled,
  countOf,
  plannedGrams,
  bandText,
  POWDER,
  POWDER_CARRIERS,
  powderCap,
  RATIOS,
  rangeOf,
  roleOf,
  roleRange,
  ROLES,
  type Role,
} from "./realism.ts";
import { TARGETS } from "./targets.ts";

/**
 * Copy/paste AI for one meal: a self-contained prompt, and the AI's answer
 * read back strictly. The answer only names foods, their roles and a rough
 * shape; the planner sets every amount itself (bounds from each food's or role's range)
 * and refits the day. Pure: never throws, never changes the day it is given.
 */

/** Limits on a pasted answer; grams beyond the largest meal's size cap are never sane. */
const LIMITS = { name: 80, items: 20, keptGrams: 60 } as const;
const MAX_GRAMS = Math.max(...KINDS.map((k) => kindCaps(k, 1).maxGrams));

/** What is wrong with a pasted answer, one kind per rule. */
export interface PasteError {
  kind:
    | "locked"
    | "json"
    | "version"
    | "stale"
    | "name"
    | "items"
    | "ingredient"
    | "role"
    | "ingredient-role"
    | "grams"
    | "duplicate"
    | "implausible";
  detail: string;
}

/** A pasted meal in its slot with the day refitted around it, or why it cannot be. */
export type Pasted =
  | { ok: true; template: MealTemplate; day: Day; snapped: boolean }
  | { ok: false; errors: PasteError[] };

/** How the AI answers (version 1); the planner reads it, never trusts it. */
interface AnswerV1 {
  v: 1;
  dayHash: string;
  name: string;
  items: { ingredient: string; role: Role; grams: number }[];
}

/** FNV-1a, 32 bits, as 8 hex digits. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Stands for one slot of the day as it is now: any change to the day makes an answer stale. */
function dayHash(day: Day, slot: Slot): string {
  const meals = day.meals.map((m) =>
    isLinked(m)
      ? [m.slot, m.link]
      : [m.slot, m.template, m.locked, m.items.map((p) => [p.ingredient, p.grams])],
  );
  return fnv1a(JSON.stringify([slot, meals]));
}

/** Foods the AI may use: everything but the parts of the user's batch recipes. */
const eaten = (table: IngredientTable) => [...table.values()].filter((i) => !i.recipeOnly);

/** The roles an ingredient may take: its usual one and any the meal list gives it. */
function rolesFor(ing: Ingredient, templates: readonly MealTemplate[]): Role[] {
  const listed = templates.flatMap((t) =>
    t.items.filter((i) => i.ingredient === ing.id).map((i) => i.role),
  );
  return [...new Set([roleOf(ing), ...listed])];
}

/** How many times the day eats what is pasted at a slot: a copy becomes a meal of its own. */
function copiesAt(day: Day, slot: Slot): number {
  const at = planned(day).find((p) => p.slot === slot);
  if (!at || at.link) return 1;
  return at.count;
}

const round = (n: number) => Math.round(n);
const macroLine = (n: Nutrients) =>
  `${round(n.kcal)} kcal, ${round(n.protein)} g protein, ${round(n.carbs)} g carbs, ${round(n.fat)} g fat, ${round(n.fiber)} g fiber`;

/** The day's target (middle of the kcal range at the target split) in kcal and grams. */
function targetTotals(): Nutrients {
  const { kcal, split } = DAY_TARGET;
  const grams = (m: (typeof MACROS)[number]) => (kcal * split[m]) / ATWATER[m];
  return {
    kcal,
    protein: grams("protein"),
    carbs: grams("carbs"),
    fat: grams("fat"),
    fiber: TARGETS.fiberMin,
  };
}

const atLeastZero = (n: Nutrients) =>
  Object.fromEntries(
    Object.entries(n).map(([k, v]) => [k, Math.max(0, v)]),
  ) as unknown as Nutrients;

/** What each copy of the slot's meal should bring for the day to hit its target, and the rest of the day. */
function remaining(day: Day, slot: Slot, table: IngredientTable) {
  const meal = mealIn(day, slot);
  const copies = copiesAt(day, slot);
  const own = meal ? scale(nutrientsOf(meal.items, table), copies) : ZERO;
  const rest = add(dayTotals(day, table), scale(own, -1));
  const each = scale(add(targetTotals(), scale(rest, -1)), 1 / copies);
  return { rest, copies, each: atLeastZero(each) };
}

function mealSection(
  day: Day,
  slot: Slot,
  templates: readonly MealTemplate[],
  table: IngredientTable,
) {
  const meal = mealIn(day, slot);
  const template = templatesOf(day, templates).find((t) => t.id === meal?.template);
  const meals = mealCount(day) + (day.meals.some((m) => m.slot === slot) ? 0 : 1);
  const caps = capsOf(template, meals);
  const { rest, copies, each } = remaining(day, slot, table);
  const band = (s: number) => round(s * DAY_TARGET.kcal);
  const others = planned(day)
    .filter((p) => p.slot !== slot && !(copies > 1 && p.link === slot))
    .map((p) => `- ${SLOT_NAME[p.slot]}: ${p.meal.name}`);
  return [
    `Suggest one ${SLOT_NAME[slot]} for my meal planner${meal ? `, to replace "${meal.name}"` : ""}.`,
    copies > 1 ? `I eat this meal ${copies} times today; the numbers below are per time.` : "",
    "",
    "This meal:",
    `- ${band(caps.kcalShare.min)}-${band(caps.kcalShare.max)} kcal (${Math.round(caps.kcalShare.min * 100)}-${Math.round(caps.kcalShare.max * 100)}% of the day), at least ${caps.proteinMin} g protein.`,
    `- To hit the day's target it should bring about: ${macroLine(each)}.`,
    "",
    "The rest of today:",
    ...(others.length ? others : ["- nothing else yet"]),
    `- together: ${macroLine(rest)}.`,
  ];
}

function rulesSection(table: IngredientTable) {
  const { kcal, macros, macroTolerance, fiberMin, vegetablesMin, maxEggsPerMeal } = TARGETS;
  const pct = (n: number) => Math.round(n * 100);
  const kinds = KINDS.map((k) => {
    const c = kindCaps(k, 1);
    const wet = c.liquid
      ? `, at least ${c.liquid.min} g liquid and ${pct(c.liquid.share)}% liquid by weight`
      : "";
    return `- a ${k}: at most ${c.maxGrams} g in all${wet}.`;
  });
  const recognised = KINDS.flatMap((k) => {
    const rule = kindCaps(k, 1).recognise;
    return rule ? [`a ${k} when ${rule.role} is at least ${pct(rule.share)}% of its grams`] : [];
  });
  const roles = ROLES.map((r) => {
    const range = roleRange(r);
    return range
      ? `- ${r}: ${range.min}-${range.max} g`
      : `- ${r}: kept as you give it, at most ${LIMITS.keptGrams} g`;
  });
  return [
    "",
    `The day: ${kcal.min}-${kcal.max} kcal; ${pct(macros.protein)}% protein / ${pct(macros.carbs)}% carbs / ${pct(macros.fat)}% fat of kcal (within ${pct(macroTolerance)} points); at least ${fiberMin} g fiber or ${Math.round(vegetablesMin)} g vegetables; ${walnutTarget(table)} g walnuts a day (the planner places them); at most ${maxEggsPerMeal} eggs per meal. Everything in grams.`,
    "",
    `Meal size (${[...recognised, "else a plate"].join(", ")}):`,
    ...kinds,
    "",
    "Each ingredient has a role; the planner keeps each row within its role's grams (or the food's own grams, listed with it):",
    ...roles,
    "Eggs come whole and walnuts are set by the planner.",
    ...powderLines(table),
    ...RATIOS.map(
      (r) =>
        `In a meal with both, ${r.part.label} weighs ${bandText(r, "at most")} of the ${r.of.label}${r.of.group ? ` (any ${r.of.group})` : ""} by cooked weight; the planner keeps it so.`,
    ),
  ];
}

/** How each protein powder is eaten: never bare, at most 2 scoops a meal (2026-12-05). */
function powderLines(table: IngredientTable): string[] {
  const { scoops, shake } = POWDER;
  const or = POWDER_CARRIERS.map((c) => ` or ${c.label}`).join("");
  return eaten(table).flatMap((ing) => {
    const cap = powderCap(ing);
    if (cap === undefined) return [];
    return [
      `${ing.id} is mixed into something: a shake of at least ${shake.min} g ${shake.label}${or}, as the ratios below say; at most ${scoops} scoops (${cap} g) a meal.`,
    ];
  });
}

const unitsOf = (ing: Ingredient) =>
  Object.entries(ing.units ?? {})
    .map(([unit, g]) => `1 ${unit} = ${g} g`)
    .join(", ");

function foodsSection(templates: readonly MealTemplate[], table: IngredientTable) {
  const one = (n: number) => Math.round(n * 10) / 10;
  const foods = eaten(table).map((ing) => {
    const p = ing.per100g;
    const per = `${one(p.kcal)} kcal, P ${one(p.protein)}, C ${one(p.carbs)}, F ${one(p.fat)}, fiber ${one(p.fiber)}`;
    const units = unitsOf(ing);
    const count = countOf(ing);
    const range = count
      ? ` | whole ${count.unit}s only, ${count.min}-${count.planned} a meal`
      : ing.range
        ? ` | ${ing.range.min}-${ing.range.max} g a meal`
        : "";
    return `${ing.id} | ${ing.name} | ${rolesFor(ing, templates).join(", ")} | ${per}${units ? ` | ${units}` : ""}${range}`;
  });
  return [
    "",
    "Use only these ingredients (id | name | roles it may have | per 100 g: kcal, grams of protein, carbs, fat, fiber | household units | its own grams a meal, if any):",
    ...foods,
  ];
}

function listSection(slot: Slot, templates: readonly MealTemplate[]) {
  const names = templates.filter((t) => listsFor(slot).includes(t.slot)).map((t) => t.name);
  return ["", `Meals I usually make for this: ${names.join("; ")}.`];
}

function answerSection(hash: string) {
  const example: AnswerV1 = {
    v: 1,
    dayHash: hash,
    name: "Short meal name",
    items: [{ ingredient: "ingredient-id", role: "protein", grams: 120 }],
  };
  return [
    "",
    `Answer with JSON only, no other text, exactly in this shape (1-${LIMITS.items} items, each ingredient once, a name of 1-${LIMITS.name} characters, grams as numbers, "dayHash" copied as it is):`,
    JSON.stringify(example, null, 2),
    "The planner re-fits every amount; your grams set the meal's shape.",
  ];
}

/**
 * A self-contained prompt for an AI to suggest a new meal for a slot: the
 * meal's kcal band and what it should bring given the rest of the day, the
 * day's rules, roles and caps, the foods it may use (per 100 g, household
 * units), and the exact answer schema with this day's hash.
 */
export function buildPrompt(
  day: Day,
  slot: Slot,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): string {
  return [
    ...mealSection(day, slot, templates, table),
    ...rulesSection(table),
    ...foodsSection(templates, table),
    ...listSection(slot, templates),
    ...answerSection(dayHash(day, slot)),
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
}

const fail = (kind: PasteError["kind"], detail: string): Pasted => ({
  ok: false,
  errors: [{ kind, detail }],
});
/** A value from the answer, short enough to show. */
const shown = (v: unknown) => JSON.stringify(v)?.slice(0, 40) ?? String(v);

/** The JSON object in the text, tolerating a code fence or words around it. */
function parse(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

const nameOf = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function headerErrors(answer: Record<string, unknown>, hash: string): PasteError[] {
  const errors: PasteError[] = [];
  if (answer.v !== 1) errors.push({ kind: "version", detail: `"v" is ${shown(answer.v)}, not 1.` });
  if (answer.dayHash !== hash)
    errors.push({
      kind: "stale",
      detail:
        "The answer is for another meal or an older version of the day. Copy the prompt again.",
    });
  const name = nameOf(answer.name);
  if (name.length < 1 || name.length > LIMITS.name)
    errors.push({ kind: "name", detail: `"name" needs 1-${LIMITS.name} characters.` });
  return errors;
}

interface Row {
  ingredient: Ingredient;
  role: Role;
  grams: number;
}

function ingredientErrors(v: unknown, ing: Ingredient | undefined, where: string): PasteError[] {
  if (ing && !ing.recipeOnly) return [];
  return [
    { kind: "ingredient", detail: `${where}: ${shown(v)} is not an ingredient on the list.` },
  ];
}

const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);

function roleErrors(
  role: unknown,
  ing: Ingredient | undefined,
  templates: readonly MealTemplate[],
  where: string,
): PasteError[] {
  if (!isRole(role))
    return [
      { kind: "role", detail: `${where}: role ${shown(role)} is not one of ${ROLES.join(", ")}.` },
    ];
  const allowed = ing ? rolesFor(ing, templates) : [role];
  if (!ing || allowed.includes(role)) return [];
  const detail = `${where}: ${ing.name} cannot be ${role} here (only ${allowed.join(", ")}).`;
  return [{ kind: "ingredient-role", detail }];
}

/** Grams beyond what one row of its kind may sanely hold: a pinch kept as given, eggs and tortillas whole. */
function gramsErrors(row: Row, where: string): PasteError[] {
  const { ingredient: ing, role, grams } = row;
  const count = countOf(ing);
  if (count && grams > (count.planned + 0.5) * count.per)
    return [
      { kind: "grams", detail: `${where}: ${grams} g is over ${count.planned} ${count.unit}s.` },
    ];
  if (!neverScaled(ing) && !rangeOf(ing, role) && grams > LIMITS.keptGrams)
    return [
      {
        kind: "grams",
        detail: `${where}: ${grams} g of ${ing.name} is over ${LIMITS.keptGrams} g.`,
      },
    ];
  return [];
}

function numberErrors(grams: unknown, where: string): PasteError[] {
  if (typeof grams === "number" && Number.isFinite(grams) && grams > 0 && grams <= MAX_GRAMS)
    return [];
  const detail = `${where}: grams ${shown(grams)} is not a number over 0 and up to ${MAX_GRAMS}.`;
  return [{ kind: "grams", detail }];
}

function readItem(
  v: unknown,
  at: number,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): { row?: Row; errors: PasteError[] } {
  const where = `Item ${at + 1}`;
  if (!isObject(v))
    return {
      errors: [{ kind: "items", detail: `${where} is not {"ingredient", "role", "grams"}.` }],
    };
  const ing = typeof v.ingredient === "string" ? table.get(v.ingredient) : undefined;
  const errors = [
    ...ingredientErrors(v.ingredient, ing, where),
    ...roleErrors(v.role, ing, templates, where),
    ...numberErrors(v.grams, where),
  ];
  if (errors.length || !ing) return { errors };
  const row: Row = { ingredient: ing, role: v.role as Role, grams: v.grams as number };
  return { row, errors: gramsErrors(row, where) };
}

/** An error for every ingredient after its first row. */
function duplicates(rows: readonly Row[]): PasteError[] {
  const ids = rows.map((r) => r.ingredient.id);
  return rows
    .filter((r, i) => ids.indexOf(r.ingredient.id) !== i)
    .map((r) => ({ kind: "duplicate", detail: `${r.ingredient.name} is listed more than once.` }));
}

function readItems(
  items: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): { rows: Row[]; errors: PasteError[] } {
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.items)
    return {
      rows: [],
      errors: [{ kind: "items", detail: `"items" needs 1-${LIMITS.items} ingredients.` }],
    };
  const read = items.map((v, i) => readItem(v, i, templates, table));
  const rows = read.flatMap((r) => (r.row ? [r.row] : []));
  return { rows, errors: [...read.flatMap((r) => r.errors), ...duplicates(rows)] };
}

/**
 * A row of the pasted meal: the AI's grams as its shape within its range (see
 * rangeOf); eggs and tortillas whole.
 */
function templateItem({ ingredient: ing, role, grams }: Row): TemplateItem {
  const range = rangeOf(ing, role);
  if (neverScaled(ing) || !range) {
    const count = countOf(ing);
    const kept = count ? plannedGrams(count, grams) : grams;
    return { ingredient: ing.id, role, grams: kept, fixed: true };
  }
  const shape = Math.min(range.max, Math.max(range.min, Math.round(grams)));
  return { ingredient: ing.id, role, grams: shape, min: range.min, max: range.max };
}

/** The list a pasted meal belongs to: its slot's, or for the third meal the one of the meal it replaces. */
function listOf(day: Day, slot: Slot, templates: readonly MealTemplate[]): MainSlot {
  if (slot !== "extra") return slot;
  const meal = mealIn(day, slot);
  return templatesOf(day, templates).find((t) => t.id === meal?.template)?.slot ?? "lunch";
}

function toTemplate(name: string, rows: readonly Row[], slot: MainSlot): MealTemplate {
  const items = rows.map(templateItem);
  const kind = kindOfRows(rows);
  return { id: adhocId({ name, kind, items }), name, slot, kind, items };
}

/**
 * A pasted meal's id: a hash of its name, kind, rows (each row's fields in one order) and note, so the
 * same meal always has the same id and a meal brought in by a link can be checked against it.
 */
export function adhocId({
  name,
  kind,
  items,
  note,
}: Pick<MealTemplate, "name" | "kind" | "items" | "note">) {
  const rows = items.map(({ ingredient, role, grams, min, max, fixed }) =>
    fixed ? { ingredient, role, grams, fixed } : { ingredient, role, grams, min, max },
  );
  // A note is hashed when there is one (a pasted meal has none, so its id is as it always was).
  const content = note === undefined ? [name, kind, rows] : [name, kind, rows, note];
  return `${AD_HOC}${fnv1a(JSON.stringify(content))}`;
}

/** The template at the slot (a copy becomes a meal of its own), the day refitted and on household portions. */
function applyTemplate(
  day: Day,
  slot: Slot,
  template: MealTemplate,
  templates: readonly MealTemplate[],
  table: IngredientTable,
) {
  const adhoc = [...day.adhoc.filter((t) => t.id !== template.id), template];
  const placed = withTemplate({ ...day, adhoc }, slot, template);
  return snapDay(balanceDay(placed, templates, table), templates, table);
}

/**
 * Read an AI's answer to buildPrompt for a slot: strictly validated (version,
 * the day's hash, name, items, known foods in roles they may have, sane grams,
 * no duplicates), then put in the slot as a meal made up for this day, the day
 * refitted by the planner (the answer's grams only shape the meal), and the
 * meal checked by the realism gate. Never throws; the day is left as it was.
 */
export function readAnswer(
  text: string,
  day: Day,
  slot: Slot,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Pasted {
  if (mealIn(day, slot)?.locked)
    return fail("locked", `The ${SLOT_NAME[slot]} is locked: unlock it to paste a meal in.`);
  const answer = parse(String(text));
  if (!isObject(answer))
    return fail("json", 'Not a JSON answer: paste the AI\'s reply, starting with {"v": 1, ...}.');
  const { rows, errors: itemErrors } = readItems(answer.items, templates, table);
  const errors = [...headerErrors(answer, dayHash(day, slot)), ...itemErrors];
  if (errors.length) return { ok: false, errors };

  const template = toTemplate(nameOf(answer.name), rows, listOf(day, slot, templates));
  const next = applyTemplate(day, slot, template, templates, table);
  const realism = evaluateDay(next.day, templates, table).meals[slot]?.realism;
  if (realism && !realism.pass)
    return {
      ok: false,
      errors: realism.problems.map((p) => ({
        kind: "implausible",
        detail: `After the planner's fit: ${p.detail}.`,
      })),
    };
  return { ok: true, template, ...next };
}
