import {
  INGREDIENTS,
  MEALS,
  TABLE,
  fitMeal,
  refitMeal,
  type Meal,
  type MealReport,
  type MealTarget,
  type Slot,
} from "@cooken/plan";
import { useId } from "react";
import { MacroBar } from "./MacroBar.tsx";
import { kcal, ratio } from "./format.ts";

const SLOT_LABEL: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch" };
const BY_NAME = [...INGREDIENTS].sort((a, b) => a.name.localeCompare(b.name));

interface Props {
  slot: Slot;
  meal: Meal | null;
  report: MealReport | null;
  target: MealTarget;
  onChange: (meal: Meal | null) => void;
}

export function MealBlock({ slot, meal, report, target, onChange }: Props) {
  const id = useId();
  const templates = MEALS.filter((t) => t.slot === slot);
  const template = meal ? MEALS.find((t) => t.id === meal.template) : undefined;

  const choose = (templateId: string) => {
    const next = MEALS.find((t) => t.id === templateId);
    onChange(next ? fitMeal(next, target, TABLE) : null);
  };
  const setGrams = (index: number, grams: number) => {
    if (!meal) return;
    onChange({ ...meal, items: meal.items.map((p, i) => (i === index ? { ...p, grams } : p)) });
  };
  const remove = (index: number) => {
    if (!meal) return;
    onChange({ ...meal, items: meal.items.filter((_, i) => i !== index) });
  };
  const addIngredient = (ingredient: string) => {
    if (!meal || !ingredient) return;
    onChange({ ...meal, items: [...meal.items, { ingredient, grams: 50 }] });
  };

  return (
    <section className="grid gap-2 border-b border-line px-3.5 py-3" aria-label={SLOT_LABEL[slot]}>
      <header className="flex items-baseline justify-between">
        <label
          className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
          htmlFor={`${id}-meal`}
        >
          {SLOT_LABEL[slot]}
        </label>
        {meal && report && (
          <span className="font-semibold">
            {kcal(report.totals.kcal)} <small className="font-normal text-muted">kcal</small>
          </span>
        )}
      </header>
      <select
        id={`${id}-meal`}
        className="w-full cursor-pointer rounded-lg border border-line bg-surface px-2.5 py-[7px] font-display text-[15.5px] font-medium"
        value={meal?.template ?? ""}
        onChange={(e) => choose(e.target.value)}
        title={template?.note}
      >
        <option value="">Choose a meal</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>

      {meal && report && (
        <>
          <div className="flex items-center gap-2.5">
            <MacroBar split={report.split} target={target.split} />
            <span className="text-xs whitespace-nowrap text-muted">{ratio(report.split)}</span>
          </div>
          <table className="w-full border-collapse text-[13px]">
            <tbody>
              {meal.items.map((p, i) => {
                const ing = TABLE.get(p.ingredient);
                const itemKcal = ((ing?.per100g.kcal ?? 0) * p.grams) / 100;
                return (
                  <tr key={`${p.ingredient}-${i}`}>
                    <td
                      className="w-full max-w-0 truncate py-0.5 pr-2"
                      title={ing?.source.description}
                    >
                      {ing?.name ?? p.ingredient}
                    </td>
                    <td className="py-0.5 whitespace-nowrap">
                      <input
                        id={`${id}-g-${i}`}
                        aria-label={`${ing?.name ?? p.ingredient} grams`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        value={p.grams}
                        onChange={(e) => setGrams(i, Math.max(0, Number(e.target.value) || 0))}
                        className="w-[58px] rounded-md border border-transparent bg-surface-2 px-1.5 py-0.5 text-right hover:border-line focus:border-line"
                      />
                      <span className="ml-[3px] text-muted">g</span>
                    </td>
                    <td className="min-w-10 py-0.5 pl-2 text-right text-muted">{kcal(itemKcal)}</td>
                    <td className="py-0.5">
                      <button
                        type="button"
                        className="size-[22px] cursor-pointer rounded-md text-base leading-none text-muted hover:bg-fail-bg hover:text-fail"
                        aria-label={`Remove ${ing?.name ?? p.ingredient}`}
                        onClick={() => remove(i)}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex gap-2">
            <select
              id={`${id}-add`}
              className="w-full min-w-0 flex-1 cursor-pointer rounded-lg border border-line bg-surface px-2.5 py-[7px] text-[13px] text-muted"
              aria-label="Add ingredient"
              value=""
              onChange={(e) => addIngredient(e.target.value)}
            >
              <option value="">+ Add ingredient</option>
              {BY_NAME.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {ing.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="flex-none cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-[13px] font-medium hover:border-accent hover:text-accent"
              title="Rescale these ingredients to the meal target"
              onClick={() => onChange(refitMeal(meal, template, target, TABLE))}
            >
              Fit to target
            </button>
          </div>
        </>
      )}
    </section>
  );
}
