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
    () => loadWeek() ?? autoFillWeek(MEALS, TABLE, targets, 0),
  );
  const report = useMemo(() => evaluateWeek(week, TABLE), [week]);

  useEffect(() => saveWeek(week), [week]);

  const setMeal = (day: Day, slot: Slot, meal: Meal | null) =>
    setWeek((w) => ({ ...w, [day]: { ...w[day], [slot]: meal } }));

  const shuffle = () => {
    const next = variant + 1;
    setVariant(next);
    setWeek(autoFillWeek(MEALS, TABLE, targets, next));
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>Cooken Planner</h1>
          <p className="tagline">
            Two meals a day · {TARGETS.kcal.min}-{TARGETS.kcal.max} kcal · 30/30/40
            protein/carbs/fat · all in grams
          </p>
        </div>
        <div className="top-actions">
          <button type="button" className="primary-btn" onClick={shuffle}>
            Auto-fill a new week
          </button>
        </div>
      </header>

      <div className="overview">
        <RulesPanel rules={report.rules} />
        <section className="targets" aria-labelledby="targets-title">
          <h2 id="targets-title">Meal targets</h2>
          <p className="targets-note">
            Every breakfast and every lunch is fitted to the same kcal and ratio, so each day adds
            up.
          </p>
          <dl>
            <div>
              <dt>Breakfast</dt>
              <dd>
                {kcal(targets.breakfast.kcal)} kcal <span>{ratio(targets.breakfast.split)}</span>
              </dd>
            </div>
            <div>
              <dt>Lunch</dt>
              <dd>
                {kcal(targets.lunch.kcal)} kcal <span>{ratio(targets.lunch.split)}</span>
              </dd>
            </div>
            <div>
              <dt>Day</dt>
              <dd>
                {kcal(targets.breakfast.kcal + targets.lunch.kcal)} kcal{" "}
                <span>30% / 30% / 40%</span>
              </dd>
            </div>
          </dl>
          <div className="legend" aria-hidden="true">
            <span className="key protein">Protein</span>
            <span className="key carbs">Carbs</span>
            <span className="key fat">Fat</span>
            <span className="key tick-key">Target</span>
          </div>
        </section>
      </div>

      <main className="week">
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

      <footer className="foot">
        Nutrition per 100 g from USDA FoodData Central unless noted; hover an ingredient for its
        source.
      </footer>
    </div>
  );
}
