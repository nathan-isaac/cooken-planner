import {
  AD_HOC,
  countOf,
  groupByMacro,
  household,
  INGREDIENTS,
  listsFor,
  matchSwap,
  rowSpec,
  SLOT_NAME,
  swapSuggestions,
  TABLE,
  nutrientsOf,
  type DayMealReport,
  type Ingredient,
  type MainSlot,
  type Meal,
  type MealTemplate,
  type Slot,
} from "@cooken/plan";
import { Fragment, useEffect, useState } from "react";
import { MACRO_COLUMNS, MacroCell } from "./MacroCell.tsx";
import { CountStepper } from "./CountStepper.tsx";
import { EstimateBadge } from "./EstimateBadge.tsx";
import { IngredientPicker, type PickerSection } from "./IngredientPicker.tsx";
import { MacroBar } from "./MacroBar.tsx";
import { grams, householdAmount, kcal, num, pct, ratio, SLOT_LABEL } from "./format.ts";

/** Ingredient, grams, kcal, the macro columns and the row buttons. */
const COLUMNS = 4 + MACRO_COLUMNS.length;
const BY_MACRO: PickerSection[] = groupByMacro(INGREDIENTS).map((g) => ({
  key: g.group,
  label: g.label,
  ingredients: g.ingredients,
}));
const kcalPer100 = (ing: Ingredient) => `${Math.round(ing.per100g.kcal)} kcal/100 g`;

/** Suggestions that do the row's job (its role) first, then everything, still grouped. */
function swapSections(
  meal: Meal,
  index: number,
  templates: readonly MealTemplate[],
): PickerSection[] {
  const template = templates.find((t) => t.id === meal.template);
  const { role } = rowSpec(meal.items[index]!, template, TABLE);
  const suggested = swapSuggestions(meal, index, templates, TABLE).map((m) => m.ingredient);
  return [{ key: "suggested", label: `Suggested · ${role}`, ingredients: suggested }, ...BY_MACRO];
}

function swapDetail(meal: Meal, index: number, templates: readonly MealTemplate[]) {
  return (ing: Ingredient) => {
    const m = matchSwap(meal, index, ing, templates, TABLE);
    const change = Math.round(m.kcalChange);
    return `→ ${m.grams} g · ${change > 0 ? "+" : change < 0 ? "−" : "±"}${Math.abs(change)} kcal`;
  };
}

/** Grams of a row the user adds: the least of a food that comes whole, else 50 g. */
function added(id: string): number {
  const ing = TABLE.get(id);
  const count = ing && countOf(ing);
  return count ? count.min * count.per : 50;
}

function SwapIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path
        d="M2.5 5h10M10 2.5 12.5 5 10 7.5M13.5 11h-10M6 8.5 3.5 11 6 13.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-3.5 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path
        d="M6.5 9.5 9.5 6.5M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Select values for "Same as <slot>". */
const SAME = "same:";
const LIST_LABEL = { breakfast: "Breakfasts", lunch: "Lunches" } as const;
const times = (n: number) => (n === 2 ? "twice" : `${n} times`);
const slotName = (slot: Slot) => SLOT_NAME[slot];
const option = (t: MealTemplate) => (
  <option key={t.id} value={t.id}>
    {t.name}
  </option>
);
const isPasted = (t: MealTemplate) => t.id.startsWith(AD_HOC);

/** The meals a slot may take: its lists (grouped when more than one), then those pasted today. */
function MealOptions({ slot, templates }: { slot: Slot; templates: readonly MealTemplate[] }) {
  const lists = listsFor(slot);
  const pasted = templates.filter(isPasted);
  const onList = (list: MainSlot) =>
    templates.filter((t) => !isPasted(t) && t.slot === list).map(option);
  return (
    <>
      {lists.length === 1
        ? lists.map(onList)
        : lists.map((list) => (
            <optgroup key={list} label={LIST_LABEL[list]}>
              {onList(list)}
            </optgroup>
          ))}
      {pasted.length > 0 && <optgroup label="Pasted for today">{pasted.map(option)}</optgroup>}
    </>
  );
}

function LockIcon({ locked }: { locked: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path
        d={locked ? "M5.5 7V5a2.5 2.5 0 0 1 5 0v2" : "M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"}
        strokeLinecap="round"
      />
    </svg>
  );
}

interface Props {
  slot: Slot;
  meal: Meal | null;
  /** The slot whose meal this one is a linked copy of. */
  link?: Slot;
  /** The other slots eating this same meal (its linked copies, or the meal and its other copies). */
  together: Slot[];
  /** Slots with a meal of their own this one may be the same as. */
  sameAs: Slot[];
  report: DayMealReport | null;
  dayKcal: number;
  /** Cooked as one batch for every time the day eats it, so it keeps exact grams. */
  batched: boolean;
  locked: boolean;
  /** The meal list and the meals pasted for this day. */
  templates: readonly MealTemplate[];
  onPick: (templateId: string) => void;
  onLink: (to: Slot) => void;
  onUnlink: () => void;
  /** Take the meal out of the day; only the third meal has it. */
  onRemove?: () => void;
  onSwap: () => void;
  onLock: (locked: boolean) => void;
  onItems: (items: Meal["items"]) => void;
  /** Swap the row at index for another ingredient. */
  onSwapItem: (index: number, ingredient: string) => void;
  /** Copy a prompt asking an AI for a new meal here. */
  onCopyPrompt: () => Promise<void>;
  /** Open the paste box for the AI's answer. */
  onPaste: () => void;
}

export function MealCard({
  slot,
  meal,
  link,
  together,
  sameAs,
  report,
  dayKcal,
  batched,
  locked,
  templates,
  onPick,
  onLink,
  onUnlink,
  onRemove,
  onSwap,
  onLock,
  onItems,
  onSwapItem,
  onCopyPrompt,
  onPaste,
}: Props) {
  const [swapping, setSwapping] = useState<number | null>(null);
  const id = `meal-${slot}`;
  const template = meal ? templates.find((t) => t.id === meal.template) : undefined;
  const pasted = template ? isPasted(template) : false;
  const items = meal?.items ?? [];

  const endSwap = (index: number) => {
    setSwapping(null);
    // Back to the row's swap button once the picker is gone.
    requestAnimationFrame(() => document.getElementById(`${id}-swap-${index}`)?.focus());
  };
  const setGrams = (index: number, value: number) =>
    onItems(items.map((p, i) => (i === index ? { ...p, grams: value } : p)));

  return (
    <section
      className={`@container grid min-w-0 grid-cols-1 content-start rounded-[14px] border bg-surface ${
        locked ? "border-accent ring-1 ring-accent" : "border-line"
      }`}
      aria-labelledby={`${id}-title`}
    >
      <header className="grid grid-cols-1 gap-3 border-b border-line p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2
              id={`${id}-title`}
              className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
            >
              {SLOT_LABEL[slot]}
            </h2>
            {onRemove && (
              <button
                type="button"
                className="cursor-pointer text-[12.5px] text-muted underline-offset-2 hover:text-fail hover:underline"
                onClick={onRemove}
                title="Take the third meal out and re-fit the day"
              >
                Remove
              </button>
            )}
          </div>
          {report && (
            <span className="font-semibold">
              {kcal(report.totals.kcal)} <small className="font-normal text-muted">kcal</small>
              {dayKcal > 0 && (
                <small className="ml-1.5 font-normal text-muted">
                  · {pct(report.totals.kcal / dayKcal)} of the day
                </small>
              )}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <label htmlFor={`${id}-select`} className="sr-only">
            {SLOT_LABEL[slot]} meal
          </label>
          <select
            id={`${id}-select`}
            className="min-w-0 flex-[1_1_220px] cursor-pointer rounded-lg border border-line bg-surface px-3 py-2 font-display text-lg font-medium disabled:cursor-not-allowed disabled:opacity-70"
            value={link ? `${SAME}${link}` : (meal?.template ?? "")}
            disabled={locked}
            onChange={(e) => {
              const value = e.target.value;
              if (value.startsWith(SAME)) onLink(value.slice(SAME.length) as Slot);
              else if (value) onPick(value);
            }}
          >
            {!meal && <option value="">Choose a {slotName(slot)}</option>}
            <MealOptions slot={slot} templates={templates} />
            {sameAs.length > 0 && (
              <optgroup label="The same meal again">
                {sameAs.map((s) => (
                  <option key={s} value={`${SAME}${s}`}>
                    Same as {slotName(s)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              className="cursor-pointer rounded-lg border border-line px-3 py-2 font-medium hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink"
              disabled={locked}
              onClick={onSwap}
              title="Swap in the next best-fitting meal"
            >
              Swap
            </button>
            <button
              type="button"
              aria-pressed={locked}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 font-medium ${
                locked
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line hover:border-accent hover:text-accent"
              }`}
              onClick={() => onLock(!locked)}
              title={
                (locked ? "Unlock so this meal can change" : "Keep this meal as it is") +
                (together.length > 0
                  ? ` (and ${together.map(slotName).join(" and ")}, the same meal)`
                  : "")
              }
            >
              <LockIcon locked={locked} />
              {locked ? "Locked" : "Lock"}
            </button>
          </div>
        </div>
        {link && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] text-muted">
            <span
              className="flex min-w-0 items-center gap-1.5"
              title="Linked: one set of amounts, counted once per copy"
            >
              <LinkIcon />
              Same as {slotName(link)}, eaten {times(together.length + 1)}
            </span>
            <button
              type="button"
              className="flex-none cursor-pointer font-semibold text-accent underline-offset-2 hover:underline"
              onClick={onUnlink}
              title="Make this a copy of its own, to change it on its own"
            >
              Unlink
            </button>
          </div>
        )}
        {!link && (together.length > 0 || batched) && (
          <div className="grid gap-1 text-[12.5px] text-muted">
            {together.length > 0 && (
              <p className="flex items-center gap-1.5">
                <LinkIcon />
                Also eaten as {together.map(slotName).join(" and ")}; edits change{" "}
                {together.length === 1 ? "both" : "all"}
              </p>
            )}
            {batched && (
              <p title="A lunch eaten more than once is cooked once, so its amounts stay in exact grams, not household portions">
                Exact grams: one batch
              </p>
            )}
          </div>
        )}
        {template?.note && (
          <p className="text-[12.5px] text-muted">From your list: {template.note}</p>
        )}
        {pasted && (
          <p className="text-[12.5px] text-muted">
            Pasted from an AI answer; the amounts are the planner's.
          </p>
        )}
        {report && (
          <div className="grid gap-1.5">
            <MacroBar split={report.split} />
            <p className="flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted">
              <span className="whitespace-nowrap">
                P {grams(report.totals.protein)} · C {grams(report.totals.carbs)} · F{" "}
                {grams(report.totals.fat)} · fiber {grams(report.totals.fiber)}
              </span>
              <span className="whitespace-nowrap">{ratio(report.split)}</span>
            </p>
          </div>
        )}
        {report && !report.realism.pass && (
          <div className="rounded-lg bg-fail-bg px-3 py-2 text-[12.5px] text-fail">
            <p className="font-semibold">Not a realistic meal as it is</p>
            <ul className="list-disc pl-4">
              {report.realism.problems.map((p) => (
                <li key={p.detail}>{p.detail}</li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {meal && (
        <div className="grid gap-3 p-4">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-[11px] tracking-[0.06em] text-muted uppercase">
                <th className="pb-1 font-semibold">Ingredient</th>
                <th className="pb-1 text-right font-semibold">Grams</th>
                <th className="pb-1 text-right font-semibold">kcal</th>
                {MACRO_COLUMNS.map((c) => (
                  <th key={c.key} className={`pb-1 text-right font-semibold ${c.show}`}>
                    <abbr title={`${c.label}, grams`} className="no-underline">
                      {c.short}
                    </abbr>
                  </th>
                ))}
                <th className="pb-1">
                  <span className="sr-only">Swap or remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((p, i) => {
                const ing = TABLE.get(p.ingredient);
                const name = ing?.name ?? p.ingredient;
                const row = nutrientsOf([p], TABLE);
                const portion = household(p, TABLE);
                const count = ing && countOf(ing);
                // A whole food's stepper shows the count, so the note beside it gives the grams.
                const note = count ? `${num(p.grams)} g` : portion && householdAmount(portion);
                return (
                  <Fragment key={`${p.ingredient}-${i}`}>
                    <tr className="border-t border-line">
                      <td
                        className="w-full max-w-0 py-1 pr-3"
                        title={`${name}. Source: ${ing?.source.description}`}
                      >
                        <div className="flex min-w-0 items-center">
                          <span className="truncate">{name}</span>
                          {ing?.estimate && <EstimateBadge why={ing.estimate} />}
                          {note && (
                            <span className="ml-1.5 hidden flex-none text-[11.5px] whitespace-nowrap text-muted @md:inline">
                              {note}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] leading-4 text-muted @md:hidden">
                          P {num(row.protein)} · C {num(row.carbs)} · F {num(row.fat)} g
                        </p>
                      </td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {count ? (
                          <CountStepper
                            id={`${id}-g-${i}`}
                            name={name}
                            count={count}
                            grams={p.grams}
                            disabled={locked}
                            onChange={(g) => setGrams(i, g)}
                          />
                        ) : (
                          <input
                            id={`${id}-g-${i}`}
                            aria-label={`${name} grams`}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={p.grams}
                            disabled={locked}
                            onChange={(e) =>
                              setGrams(i, Math.max(0, Math.round(Number(e.target.value) || 0)))
                            }
                            className="w-[68px] rounded-md border border-transparent bg-surface-2 px-2 py-0.5 text-right hover:border-line focus:border-line disabled:bg-transparent"
                          />
                        )}
                        <span className={`ml-1 text-muted ${count ? "invisible" : ""}`}>g</span>
                        {note && (
                          <p className="pr-[18px] text-[11.5px] leading-4 text-muted @md:hidden">
                            {note}
                          </p>
                        )}
                      </td>
                      <td className="min-w-12 py-1 pl-3 text-right text-muted">{kcal(row.kcal)}</td>
                      {MACRO_COLUMNS.map((c) => (
                        <MacroCell
                          key={c.key}
                          column={c}
                          grams={row[c.key]}
                          of={report?.totals[c.key] ?? 0}
                        />
                      ))}
                      <td className="py-1 pl-1">
                        <div className="flex items-center gap-0.5">
                          <button
                            id={`${id}-swap-${i}`}
                            type="button"
                            title="Swap"
                            aria-label={`Swap ${name}`}
                            aria-expanded={swapping === i}
                            disabled={locked}
                            onClick={() => setSwapping(swapping === i ? null : i)}
                            className={`grid size-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-accent disabled:invisible ${
                              swapping === i ? "bg-surface-2 text-accent" : ""
                            }`}
                          >
                            <SwapIcon />
                          </button>
                          <button
                            type="button"
                            title="Remove"
                            className="grid size-6 cursor-pointer place-items-center rounded-md text-base leading-none text-muted hover:bg-fail-bg hover:text-fail disabled:invisible"
                            aria-label={`Remove ${name}`}
                            disabled={locked}
                            onClick={() => onItems(items.filter((_, j) => j !== i))}
                          >
                            ×
                          </button>
                        </div>
                      </td>
                    </tr>
                    {swapping === i && !locked && (
                      <tr>
                        <td colSpan={COLUMNS} className="pt-1 pb-2">
                          <IngredientPicker
                            id={`${id}-swap-${i}-picker`}
                            mode="swap"
                            label={`Swap ${name} for`}
                            placeholder={`Swap ${name} for…`}
                            sections={swapSections(meal, i, templates)}
                            detail={swapDetail(meal, i, templates)}
                            onPick={(to) => onSwapItem(i, to)}
                            onClose={() => endSwap(i)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            {report && items.length > 1 && (
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  <th scope="row" className="py-1.5 pr-3 text-left">
                    Total
                    <p className="text-[11.5px] leading-4 font-normal text-muted @md:hidden">
                      P {num(report.totals.protein)} · C {num(report.totals.carbs)} · F{" "}
                      {num(report.totals.fat)} g
                    </p>
                  </th>
                  <td className="py-1.5 pr-[22px] text-right">
                    {num(items.reduce((g, p) => g + p.grams, 0))}
                  </td>
                  <td className="py-1.5 pl-3 text-right">{kcal(report.totals.kcal)}</td>
                  {MACRO_COLUMNS.map((c) => (
                    <td key={c.key} className={`py-1.5 pl-2 text-right ${c.show}`}>
                      {num(report.totals[c.key])}
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
          {!locked && (
            <IngredientPicker
              id={`${id}-add`}
              label={`Add an ingredient to ${slot}`}
              mode="add"
              placeholder="+ Add an ingredient"
              sections={BY_MACRO}
              detail={kcalPer100}
              onPick={(ingredient) => onItems([...items, { ingredient, grams: added(ingredient) }])}
            />
          )}
        </div>
      )}
      <AskAi slot={slot} locked={locked} onCopyPrompt={onCopyPrompt} onPaste={onPaste} />
    </section>
  );
}

/** Ask an AI for a new meal here: copy a prompt, paste its answer back. */
function AskAi({
  slot,
  locked,
  onCopyPrompt,
  onPaste,
}: Pick<Props, "slot" | "locked" | "onCopyPrompt" | "onPaste">) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);
  const small =
    "cursor-pointer rounded-lg border border-line px-2.5 py-1 font-medium text-ink hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink";
  const why = locked ? `Unlock this ${slotName(slot)} to ask an AI for a new one` : undefined;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-3 text-[12.5px] text-muted">
      <span className="mr-auto">{locked ? "Unlock to ask an AI" : "Ask an AI"}</span>
      <div className="flex gap-2">
        <button
          type="button"
          className={small}
          disabled={locked}
          title={
            why ??
            `Copy a prompt asking an AI for a new ${slotName(slot)}: its targets, your foods and the answer format`
          }
          onClick={() =>
            onCopyPrompt().then(
              () => setCopied("yes"),
              () => setCopied("failed"),
            )
          }
        >
          <span aria-live="polite">
            {copied === "yes" ? "Copied" : copied === "failed" ? "Could not copy" : "Copy prompt"}
          </span>
        </button>
        <button
          type="button"
          className={small}
          disabled={locked}
          title={why ?? "Paste the AI's answer, check it and preview the day"}
          onClick={onPaste}
        >
          Paste answer
        </button>
      </div>
    </div>
  );
}
