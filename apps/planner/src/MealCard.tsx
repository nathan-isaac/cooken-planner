import {
  groupByMacro,
  INGREDIENTS,
  MEALS,
  TABLE,
  type Meal,
  type MealReport,
  type Slot,
} from "@cooken/plan";
import { MacroBar } from "./MacroBar.tsx";
import { grams, kcal, pct, ratio } from "./format.ts";

const SLOT_LABEL: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch" };
const BY_MACRO = groupByMacro(INGREDIENTS);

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
}: Props) {
  const id = `meal-${slot}`;
  const templates = MEALS.filter((t) => t.slot === slot);
  const template = meal ? MEALS.find((t) => t.id === meal.template) : undefined;
  const items = meal?.items ?? [];

  const setGrams = (index: number, value: number) =>
    onItems(items.map((p, i) => (i === index ? { ...p, grams: value } : p)));

  return (
    <section
      className={`grid min-w-0 content-start overflow-hidden rounded-[14px] border bg-surface ${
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
                <th className="pb-1">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((p, i) => {
                const ing = TABLE.get(p.ingredient);
                const name = ing?.name ?? p.ingredient;
                return (
                  <tr key={`${p.ingredient}-${i}`} className="border-t border-line">
                    <td
                      className="w-full max-w-0 truncate py-1 pr-3"
                      title={`${name}. Source: ${ing?.source.description}`}
                    >
                      {name}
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
                    <td className="min-w-12 py-1 pl-3 text-right text-muted">
                      {kcal(((ing?.per100g.kcal ?? 0) * p.grams) / 100)}
                    </td>
                    <td className="py-1 pl-1">
                      <button
                        type="button"
                        className="size-6 cursor-pointer rounded-md text-base leading-none text-muted hover:bg-fail-bg hover:text-fail disabled:invisible"
                        aria-label={`Remove ${name}`}
                        disabled={locked}
                        onClick={() => onItems(items.filter((_, j) => j !== i))}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!locked && (
            <>
              <label htmlFor={`${id}-add`} className="sr-only">
                Add an ingredient to {slot}
              </label>
              <select
                id={`${id}-add`}
                className="w-full cursor-pointer rounded-lg border border-dashed border-line bg-surface px-3 py-2 text-muted"
                value=""
                onChange={(e) =>
                  e.target.value && onItems([...items, { ingredient: e.target.value, grams: 50 }])
                }
              >
                <option value="">+ Add an ingredient</option>
                {BY_MACRO.map((g) => (
                  <optgroup key={g.group} label={g.label}>
                    {g.ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </>
          )}
        </div>
      )}
    </section>
  );
}
