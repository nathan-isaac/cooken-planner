import {
  DAY_NAMES,
  SLOTS,
  TARGETS,
  type Day,
  type DayPlan,
  type DayReport,
  type Meal,
  type MealTarget,
  type Slot,
} from "@cooken/plan";
import { MacroBar } from "./MacroBar.tsx";
import { MealBlock } from "./MealBlock.tsx";
import { Status } from "./Status.tsx";
import { grams, kcal, ratio } from "./format.ts";

interface Props {
  day: Day;
  plan: DayPlan;
  report: DayReport;
  targets: Record<Slot, MealTarget>;
  onChange: (slot: Slot, meal: Meal | null) => void;
}

export function DayCard({ day, plan, report, targets, onChange }: Props) {
  const allPass = report.checks.every((c) => c.pass);
  const check = (id: string) => report.checks.find((c) => c.id === id);
  return (
    <article className={`day ${allPass ? "pass" : "fail"}`} aria-labelledby={`day-${day}`}>
      <header className="day-head">
        <h3 id={`day-${day}`}>{DAY_NAMES[day]}</h3>
        <span className="day-kcal">
          {kcal(report.totals.kcal)} <small>kcal</small>
        </span>
      </header>

      {SLOTS.map((slot) => (
        <MealBlock
          key={slot}
          slot={slot}
          meal={plan[slot]}
          report={report.meals[slot]}
          target={targets[slot]}
          onChange={(meal) => onChange(slot, meal)}
        />
      ))}

      <footer className="day-totals">
        <div className="totals-macros">
          <MacroBar split={report.split} target={TARGETS.macros} />
          <span className="meal-ratio">{ratio(report.split)}</span>
        </div>
        <dl className="totals-grid">
          <div>
            <dt>Protein</dt>
            <dd>{grams(report.totals.protein)}</dd>
          </div>
          <div>
            <dt>Carbs</dt>
            <dd>{grams(report.totals.carbs)}</dd>
          </div>
          <div>
            <dt>Fat</dt>
            <dd>{grams(report.totals.fat)}</dd>
          </div>
          <div>
            <dt>Fiber</dt>
            <dd>{grams(report.totals.fiber)}</dd>
          </div>
          <div>
            <dt>Veg</dt>
            <dd>{grams(report.vegetables)}</dd>
          </div>
          <div>
            <dt>Walnuts</dt>
            <dd>{grams(report.walnuts)}</dd>
          </div>
        </dl>
        <ul className="day-checks">
          {(["kcal", "macros", "fiber-veg", "walnuts"] as const).map((id) => {
            const c = check(id);
            return c ? (
              <li key={id} title={c.detail}>
                <Status pass={c.pass} />
                <span>{c.label}</span>
              </li>
            ) : null;
          })}
        </ul>
      </footer>
    </article>
  );
}
