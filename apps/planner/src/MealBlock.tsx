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
    <section className={`meal ${slot}`} aria-label={SLOT_LABEL[slot]}>
      <header className="meal-head">
        <label className="slot-label" htmlFor={`${id}-meal`}>
          {SLOT_LABEL[slot]}
        </label>
        {meal && report && (
          <span className="meal-kcal">
            {kcal(report.totals.kcal)} <small>kcal</small>
          </span>
        )}
      </header>
      <select
        id={`${id}-meal`}
        className="meal-select"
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
          <div className="meal-macros">
            <MacroBar split={report.split} target={target.split} />
            <span className="meal-ratio">{ratio(report.split)}</span>
          </div>
          <table className="items">
            <tbody>
              {meal.items.map((p, i) => {
                const ing = TABLE.get(p.ingredient);
                const itemKcal = ((ing?.per100g.kcal ?? 0) * p.grams) / 100;
                return (
                  <tr key={`${p.ingredient}-${i}`}>
                    <td className="item-name" title={ing?.source.description}>
                      {ing?.name ?? p.ingredient}
                    </td>
                    <td className="item-grams">
                      <input
                        id={`${id}-g-${i}`}
                        aria-label={`${ing?.name ?? p.ingredient} grams`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        value={p.grams}
                        onChange={(e) => setGrams(i, Math.max(0, Number(e.target.value) || 0))}
                      />
                      <span className="unit">g</span>
                    </td>
                    <td className="item-kcal">{kcal(itemKcal)}</td>
                    <td className="item-remove">
                      <button
                        type="button"
                        className="icon-btn"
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
          <div className="meal-actions">
            <select
              id={`${id}-add`}
              className="add-select"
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
              className="ghost-btn"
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
