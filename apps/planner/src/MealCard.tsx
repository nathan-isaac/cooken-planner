import {
  groupByMacro,
  INGREDIENTS,
  macroGroup,
  matchSwap,
  MEALS,
  swapSuggestions,
  TABLE,
  nutrientsOf,
  type Ingredient,
  type Meal,
  type MealReport,
  type Portion,
  type Slot,
} from "@cooken/plan";
import { Fragment, useState } from "react";
import { MACRO_COLUMNS, MacroCell, round } from "./MacroCell.tsx";
import { EstimateBadge } from "./EstimateBadge.tsx";
import { IngredientPicker, type PickerSection } from "./IngredientPicker.tsx";
import { MacroBar } from "./MacroBar.tsx";
import { grams, kcal, pct, ratio } from "./format.ts";

const SLOT_LABEL: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch" };
/** Ingredient, grams, kcal, the macro columns and the row buttons. */
const COLUMNS = 4 + MACRO_COLUMNS.length;
const BY_MACRO: PickerSection[] = groupByMacro(INGREDIENTS).map((g) => ({
  key: g.group,
  label: g.label,
  ingredients: g.ingredients,
}));
const kcalPer100 = (ing: Ingredient) => `${Math.round(ing.per100g.kcal)} kcal/100 g`;

/** Suggestions from the row's macro group first, then everything, still grouped. */
function swapSections(row: Portion): PickerSection[] {
  const group = macroGroup(TABLE.get(row.ingredient)!);
  const kept = group === "seasoning" ? "grams" : group;
  const suggested = swapSuggestions(row, TABLE).map((m) => m.ingredient);
  return [
    { key: "suggested", label: `Suggested · same ${kept}`, ingredients: suggested },
    ...BY_MACRO,
  ];
}

function swapDetail(row: Portion) {
  return (ing: Ingredient) => {
    const m = matchSwap(row, ing, TABLE);
    const change = Math.round(m.kcalChange);
    return `→ ${m.grams} g · ${change > 0 ? "+" : change < 0 ? "−" : "±"}${Math.abs(change)} kcal`;
  };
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
  report: MealReport | null;
  dayKcal: number;
  locked: boolean;
  onPick: (templateId: string) => void;
  onSwap: () => void;
  onLock: (locked: boolean) => void;
  onItems: (items: Meal["items"]) => void;
  /** Swap the row at index for another ingredient. */
  onSwapItem: (index: number, ingredient: string) => void;
}

export function MealCard({
  slot,
  meal,
  report,
  dayKcal,
  locked,
  onPick,
  onSwap,
  onLock,
  onItems,
  onSwapItem,
}: Props) {
  const [swapping, setSwapping] = useState<number | null>(null);
  const id = `meal-${slot}`;
  const templates = MEALS.filter((t) => t.slot === slot);
  const template = meal ? MEALS.find((t) => t.id === meal.template) : undefined;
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
      className={`@container grid min-w-0 content-start rounded-[14px] border bg-surface ${
        locked ? "border-accent ring-1 ring-accent" : "border-line"
      }`}
      aria-labelledby={`${id}-title`}
    >
      <header className="grid gap-3 border-b border-line p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id={`${id}-title`}
            className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
          >
            {SLOT_LABEL[slot]}
          </h2>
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
            value={meal?.template ?? ""}
            disabled={locked}
            onChange={(e) => e.target.value && onPick(e.target.value)}
          >
            {!meal && <option value="">Choose a {slot}</option>}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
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
              title={locked ? "Unlock so this meal can change" : "Keep this meal as it is"}
            >
              <LockIcon locked={locked} />
              {locked ? "Locked" : "Lock"}
            </button>
          </div>
        </div>
        {template?.note && (
          <p className="text-[12.5px] text-muted">From your list: {template.note}</p>
        )}
        {report && (
          <div className="grid gap-1.5">
            <MacroBar split={report.split} />
            <p className="flex justify-between gap-3 text-[12.5px] text-muted">
              <span>
                P {grams(report.totals.protein)} · C {grams(report.totals.carbs)} · F{" "}
                {grams(report.totals.fat)} · fiber {grams(report.totals.fiber)}
              </span>
              <span>{ratio(report.split)}</span>
            </p>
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
                        </div>
                        <p className="text-[11.5px] leading-4 text-muted @md:hidden">
                          P {round(row.protein)} · C {round(row.carbs)} · F {round(row.fat)} g
                        </p>
                      </td>
                      <td className="py-1 text-right whitespace-nowrap">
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
                        <span className="ml-1 text-muted">g</span>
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
                            sections={swapSections(p)}
                            detail={swapDetail(p)}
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
                      P {round(report.totals.protein)} · C {round(report.totals.carbs)} · F{" "}
                      {round(report.totals.fat)} g
                    </p>
                  </th>
                  <td className="py-1.5 pr-[22px] text-right">
                    {round(items.reduce((g, p) => g + p.grams, 0))}
                  </td>
                  <td className="py-1.5 pl-3 text-right">{kcal(report.totals.kcal)}</td>
                  {MACRO_COLUMNS.map((c) => (
                    <td key={c.key} className={`py-1.5 pl-2 text-right ${c.show}`}>
                      {round(report.totals[c.key])}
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
              onPick={(ingredient) => onItems([...items, { ingredient, grams: 50 }])}
            />
          )}
        </div>
      )}
    </section>
  );
}
