import {
  balanceDay,
  chooseMeal,
  dayGap,
  EMPTY_DAY,
  evaluateDay,
  generateDay,
  newDay,
  suggestFixes,
  MEALS,
  NO_LOCKS,
  SLOTS,
  swapInDay,
  swapMeal,
  TABLE,
  TARGETS,
  type DayPlan,
  type Meal,
  type SavedDay,
  type Suggestion,
  type Slot,
} from "@cooken/plan";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DaySummary } from "./DaySummary.tsx";
import { describeFix, FixPanel } from "./FixPanel.tsx";
import { MealCard } from "./MealCard.tsx";
import { loadDay, saveDay } from "./storage.ts";

function initial(): SavedDay {
  return (
    loadDay() ?? {
      plan: generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE),
      locks: NO_LOCKS,
      fitted: true,
    }
  );
}

/** How many steps Undo can go back. */
const HISTORY = 100;

const isTyping = (el: Element | null) =>
  el instanceof HTMLInputElement ||
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement;

export function App() {
  const [day, setDay] = useState<SavedDay>(initial);
  const [past, setPast] = useState<SavedDay[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const { plan, locks, fitted } = day;
  const report = useMemo(() => evaluateDay(plan, TABLE), [plan]);
  const gap = useMemo(() => dayGap(report.totals), [report]);
  const suggestions = useMemo(
    () => (gap.off ? suggestFixes(plan, locks, MEALS, TABLE) : []),
    [gap.off, plan, locks],
  );
  useEffect(() => saveDay(day), [day]);

  /** Every change goes through here, so Undo can step back through all of them. */
  const commit = (next: Partial<SavedDay>, message: string | null = null) => {
    setPast((p) => [...p.slice(-(HISTORY - 1)), day]);
    setDay({ ...day, ...next });
    setNotice(message);
  };
  const planned = (next: DayPlan) => commit({ plan: next, fitted: true });
  const undo = useCallback(() => {
    const previous = past.at(-1);
    if (!previous) return;
    setPast(past.slice(0, -1));
    setDay(previous);
    setNotice(null);
  }, [past]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Inputs keep their own text undo.
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      if (isTyping(document.activeElement)) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const meal = (slot: Slot) => plan[slot];
  const editItems = (slot: Slot, items: Meal["items"]) => {
    const current = plan[slot];
    if (current) commit({ plan: { ...plan, [slot]: { ...current, items } }, fitted: false });
  };
  const swapItem = (slot: Slot, index: number, to: string) => {
    const from = plan[slot]?.items[index];
    const result = swapInDay(plan, locks, fitted, slot, index, to, MEALS, TABLE);
    const name = (id: string | undefined) => (id ? (TABLE.get(id)?.name ?? id) : "");
    const grams = result.plan[slot]?.items[index]?.grams;
    commit(
      { plan: result.plan, fitted: result.refitted },
      `Swapped ${name(from?.ingredient)} for ${name(to)} (${grams} g)` +
        (result.refitted ? "; the day was re-fitted around it." : "; nothing else changed."),
    );
  };
  const applyFix = (s: Suggestion) =>
    commit({ plan: s.plan, fitted: false }, `Applied: ${describeFix(s.fix)}.`);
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
            className="cursor-pointer rounded-full border border-line px-4 py-2.5 font-semibold hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink"
            disabled={past.length === 0}
            onClick={undo}
            title="Undo the last change (Ctrl+Z or ⌘Z)"
          >
            Undo
          </button>
          <button
            type="button"
            className={`cursor-pointer rounded-full border px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
              met
                ? "border-line hover:border-accent hover:text-accent"
                : "border-accent text-accent hover:bg-accent hover:text-accent-ink"
            }`}
            disabled={allLocked}
            onClick={() => planned(balanceDay(plan, locks, MEALS, TABLE))}
            title="Re-fit the grams of the unlocked meals to the daily targets"
          >
            Balance the day
          </button>
          <button
            type="button"
            className="cursor-pointer rounded-full bg-accent px-4 py-2.5 font-semibold text-accent-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={allLocked}
            onClick={() => planned(newDay(plan, locks, MEALS, TABLE))}
            title="Plan a different day, keeping locked meals"
          >
            New day
          </button>
        </div>
      </header>

      <DaySummary report={report} />

      {gap.off && SLOTS.every((s) => plan[s]) && (
        <FixPanel gap={gap} suggestions={suggestions} onApply={applyFix} />
      )}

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
              if (template) planned(chooseMeal(slot, template, plan, locks, MEALS, TABLE));
            }}
            onSwap={() => planned(swapMeal(slot, plan, locks, MEALS, TABLE))}
            onLock={(locked) => commit({ locks: { ...locks, [slot]: locked } })}
            onItems={(items) => editItems(slot, items)}
            onSwapItem={(index, to) => swapItem(slot, index, to)}
          />
        ))}
      </main>

      <footer className="text-[12.5px] text-muted">
        Pick or swap a meal and the rest of the day is fitted around it; lock a meal to keep it as
        it is. Swap an ingredient with ⇄: it keeps the row's main macro, and the day is re-fitted
        only if the meal is unlocked and you have not edited grams by hand. After hand edits, use
        Balance the day. Nutrition per 100 g from USDA FoodData Central (Statitrak's catalog) unless
        noted; hover an ingredient for its source.
      </footer>
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-[max(16px,env(safe-area-inset-left,0px))] pb-[calc(16px+env(safe-area-inset-bottom,0px))]"
      >
        {notice && (
          <p className="pointer-events-auto flex max-w-xl flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] bg-ink px-4 py-2.5 text-bg shadow-lg">
            <span>{notice}</span>
            <button
              type="button"
              className="cursor-pointer font-semibold underline underline-offset-2"
              onClick={undo}
            >
              Undo
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
