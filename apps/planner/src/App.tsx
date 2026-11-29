import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  generateDay,
  MEALS,
  NO_LOCKS,
  SLOTS,
  swapMeal,
  TABLE,
  TARGETS,
  type DayPlan,
  type Locks,
  type Meal,
  type Slot,
} from "@cooken/plan";
import { useEffect, useMemo, useState } from "react";
import { DaySummary } from "./DaySummary.tsx";
import { MealCard } from "./MealCard.tsx";
import { loadDay, saveDay, type Saved } from "./storage.ts";

function initial(): Saved {
  return loadDay() ?? { plan: generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE), locks: NO_LOCKS };
}

/** A fresh day: keep locked meals, pick a random breakfast, and fit the best lunch to it. */
function newDay(plan: DayPlan, locks: Locks): DayPlan {
  const kept: DayPlan = {
    breakfast: locks.breakfast ? plan.breakfast : null,
    lunch: locks.lunch ? plan.lunch : null,
  };
  if (locks.breakfast) return generateDay(kept, locks, MEALS, TABLE);
  const choices = MEALS.filter((t) => t.slot === "breakfast" && t.id !== plan.breakfast?.template);
  const pick = choices[Math.floor(Math.random() * choices.length)];
  return pick
    ? chooseMeal("breakfast", pick, kept, locks, MEALS, TABLE)
    : generateDay(kept, locks, MEALS, TABLE);
}

export function App() {
  const [{ plan, locks }, setState] = useState<Saved>(initial);
  const report = useMemo(() => evaluateDay(plan, TABLE), [plan]);
  useEffect(() => saveDay({ plan, locks }), [plan, locks]);

  const setPlan = (next: DayPlan) => setState((s) => ({ ...s, plan: next }));
  const meal = (slot: Slot) => plan[slot];
  const editItems = (slot: Slot, items: Meal["items"]) => {
    const current = plan[slot];
    if (current) setPlan({ ...plan, [slot]: { ...current, items } });
  };
  const allLocked = SLOTS.every((s) => locks[s]);
  const met = report.checks.every((c) => c.pass);

  return (
    <div className="mx-auto grid max-w-[1280px] gap-5 pt-7 pb-12 pr-[max(16px,env(safe-area-inset-right,0px))] pl-[max(16px,env(safe-area-inset-left,0px))]">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-[30px] font-bold tracking-[-0.02em]">Cooken Planner</h1>
          <p className="mt-0.5 text-muted">
            One day, breakfast and lunch · {TARGETS.kcal.min}-{TARGETS.kcal.max} kcal · 30/30/40 ·
            all in grams
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`cursor-pointer rounded-full border px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
              met
                ? "border-line hover:border-accent hover:text-accent"
                : "border-accent text-accent hover:bg-accent hover:text-accent-ink"
            }`}
            disabled={allLocked}
            onClick={() => setPlan(balanceDay(plan, locks, MEALS, TABLE))}
            title="Re-fit the grams of the unlocked meals to the daily targets"
          >
            Balance the day
          </button>
          <button
            type="button"
            className="cursor-pointer rounded-full bg-accent px-4 py-2.5 font-semibold text-accent-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={allLocked}
            onClick={() => setPlan(newDay(plan, locks))}
            title="Plan a different day, keeping locked meals"
          >
            New day
          </button>
        </div>
      </header>

      <DaySummary report={report} />

      <main className="grid items-start gap-4 md:grid-cols-2">
        {SLOTS.map((slot) => (
          <MealCard
            key={slot}
            slot={slot}
            meal={meal(slot)}
            report={report.meals[slot]}
            dayKcal={report.totals.kcal}
            locked={locks[slot]}
            onPick={(id) => {
              const template = MEALS.find((t) => t.id === id);
              if (template) setPlan(chooseMeal(slot, template, plan, locks, MEALS, TABLE));
            }}
            onSwap={() => setPlan(swapMeal(slot, plan, locks, MEALS, TABLE))}
            onLock={(locked) => setState((s) => ({ ...s, locks: { ...s.locks, [slot]: locked } }))}
            onItems={(items) => editItems(slot, items)}
          />
        ))}
      </main>

      <footer className="text-[12.5px] text-muted">
        Pick or swap a meal and the rest of the day is fitted around it; lock a meal to keep it as
        it is. After editing grams by hand, use Balance the day. Nutrition per 100 g from USDA
        FoodData Central unless noted; hover an ingredient for its source.
      </footer>
    </div>
  );
}
