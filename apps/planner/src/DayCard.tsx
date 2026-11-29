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
    <article
      className="grid min-w-0 snap-start overflow-hidden rounded-[10px] border border-line bg-surface"
      aria-labelledby={`day-${day}`}
    >
      <header
        className={`flex items-baseline justify-between border-b-[3px] px-3.5 pt-3 pb-2.5 ${
          allPass ? "border-pass" : "border-fail"
        }`}
      >
        <h3 id={`day-${day}`} className="text-lg font-bold">
          {DAY_NAMES[day]}
        </h3>
        <span className="font-semibold">
          {kcal(report.totals.kcal)} <small className="font-normal text-muted">kcal</small>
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

      <footer className="grid gap-2.5 bg-surface-2 px-3.5 pt-3 pb-3.5">
        <div className="flex items-center gap-2.5">
          <MacroBar split={report.split} target={TARGETS.macros} />
          <span className="text-xs whitespace-nowrap text-muted">{ratio(report.split)}</span>
        </div>
        <dl className="grid grid-cols-3 gap-x-2.5 gap-y-1.5">
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Protein</dt>
            <dd className="font-semibold">{grams(report.totals.protein)}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Carbs</dt>
            <dd className="font-semibold">{grams(report.totals.carbs)}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Fat</dt>
            <dd className="font-semibold">{grams(report.totals.fat)}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Fiber</dt>
            <dd className="font-semibold">{grams(report.totals.fiber)}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Veg</dt>
            <dd className="font-semibold">{grams(report.vegetables)}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.06em] text-muted uppercase">Walnuts</dt>
            <dd className="font-semibold">{grams(report.walnuts)}</dd>
          </div>
        </dl>
        <ul className="grid gap-1 text-[12.5px]">
          {(["kcal", "macros", "fiber-veg", "walnuts"] as const).map((id) => {
            const c = check(id);
            return c ? (
              <li key={id} title={c.detail} className="flex items-center gap-2">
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
