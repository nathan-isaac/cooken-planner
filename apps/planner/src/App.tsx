import {
  autoFillWeek,
  DAYS,
  DEFAULT_SLOT_TARGETS,
  evaluateWeek,
  MEALS,
  TABLE,
  TARGETS,
  type Day,
  type Meal,
  type Slot,
  type Week,
} from "@cooken/plan";
import { useEffect, useMemo, useState } from "react";
import { DayCard } from "./DayCard.tsx";
import { RulesPanel } from "./RulesPanel.tsx";
import { kcal, ratio } from "./format.ts";
import { loadWeek, saveWeek } from "./storage.ts";

const targets = DEFAULT_SLOT_TARGETS;

export function App() {
  const [variant, setVariant] = useState(0);
  const [week, setWeek] = useState<Week>(
    () => loadWeek() ?? autoFillWeek(MEALS, TABLE, targets).week,
  );
  const report = useMemo(() => evaluateWeek(week, TABLE), [week]);

  useEffect(() => saveWeek(week), [week]);

  const setMeal = (day: Day, slot: Slot, meal: Meal | null) =>
    setWeek((w) => ({ ...w, [day]: { ...w[day], [slot]: meal } }));

  const shuffle = () => {
    const fill = autoFillWeek(MEALS, TABLE, targets, variant + 1);
    setVariant(fill.variant);
    setWeek(fill.week);
  };

  return (
    <div className="mx-auto grid max-w-[2200px] gap-5 pt-6 pb-10 pr-[max(16px,env(safe-area-inset-right,0px))] pl-[max(16px,env(safe-area-inset-left,0px))]">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-[30px] font-bold tracking-[-0.02em]">Cooken Planner</h1>
          <p className="mt-0.5 text-muted">
            Two meals a day · {TARGETS.kcal.min}-{TARGETS.kcal.max} kcal · 30/30/40
            protein/carbs/fat · all in grams
          </p>
        </div>
        <div>
          <button
            type="button"
            className="cursor-pointer rounded-full bg-accent px-[18px] py-2.5 font-semibold text-accent-ink hover:brightness-110"
            onClick={shuffle}
          >
            Auto-fill a new week
          </button>
        </div>
      </header>

      <div className="grid gap-4 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <RulesPanel rules={report.rules} />
        <section
          className="grid min-w-0 content-start gap-2.5 rounded-[10px] border border-line bg-surface px-[18px] py-4"
          aria-labelledby="targets-title"
        >
          <h2 id="targets-title" className="text-[17px] font-bold">
            Meal targets
          </h2>
          <p className="text-muted">
            Every breakfast and every lunch is fitted to the same kcal and ratio, so each day adds
            up.
          </p>
          <dl className="grid gap-1.5">
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <dt className="font-medium">Breakfast</dt>
              <dd className="font-semibold">
                {kcal(targets.breakfast.kcal)} kcal{" "}
                <span className="ml-1.5 font-normal text-muted">
                  {ratio(targets.breakfast.split)}
                </span>
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <dt className="font-medium">Lunch</dt>
              <dd className="font-semibold">
                {kcal(targets.lunch.kcal)} kcal{" "}
                <span className="ml-1.5 font-normal text-muted">{ratio(targets.lunch.split)}</span>
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <dt className="font-medium">Day</dt>
              <dd className="font-semibold">
                {kcal(targets.breakfast.kcal + targets.lunch.kcal)} kcal{" "}
                <span className="ml-1.5 font-normal text-muted">30% / 30% / 40%</span>
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted" aria-hidden="true">
            {(
              [
                ["Protein", "bg-protein"],
                ["Carbs", "bg-carbs"],
                ["Fat", "bg-fat"],
              ] as const
            ).map(([label, color]) => (
              <span key={label} className="flex items-center gap-1.5">
                <i className={`size-2.5 rounded-xs ${color}`} />
                {label}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <i className="h-3 w-0.5 bg-ink" />
              Target
            </span>
          </div>
        </section>
      </div>

      <main className="grid snap-x snap-proximity auto-cols-[minmax(300px,1fr)] grid-flow-col items-start gap-3 overflow-x-auto pb-2">
        {DAYS.map((day) => (
          <DayCard
            key={day}
            day={day}
            plan={week[day]}
            report={report.days[day]}
            targets={targets}
            onChange={(slot, meal) => setMeal(day, slot, meal)}
          />
        ))}
      </main>

      <footer className="text-[12.5px] text-muted">
        Nutrition per 100 g from USDA FoodData Central unless noted; hover an ingredient for its
        source.
      </footer>
    </div>
  );
}
