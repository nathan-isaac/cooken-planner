import { TARGETS, type DayReport } from "@cooken/plan";
import { MacroBar } from "./MacroBar.tsx";
import { Status } from "./Status.tsx";
import { grams, kcal, pct } from "./format.ts";

const MACROS = [
  ["protein", "Protein", "bg-protein"],
  ["carbs", "Carbs", "bg-carbs"],
  ["fat", "Fat", "bg-fat"],
] as const;

/** Where the day's kcal sits on a scale around the target range. */
function KcalGauge({ value }: { value: number }) {
  const lo = 1400;
  const hi = 2150;
  const at = (v: number) => `${((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100}%`;
  const ok = value >= TARGETS.kcal.min && value <= TARGETS.kcal.max;
  return (
    <div className="relative h-2.5 rounded-full bg-surface-2" aria-hidden="true">
      <div
        className="absolute inset-y-0 rounded-full bg-pass-bg ring-1 ring-pass/40"
        style={{ left: at(TARGETS.kcal.min), right: `calc(100% - ${at(TARGETS.kcal.max)})` }}
      />
      <div
        className={`absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full ${ok ? "bg-pass" : "bg-fail"}`}
        style={{ left: at(value) }}
      />
    </div>
  );
}

export function DaySummary({
  report,
  exactGrams,
}: {
  report: DayReport;
  /** The planner's fit could not land on household portions, so amounts are exact grams. */
  exactGrams: boolean;
}) {
  const passed = report.checks.filter((c) => c.pass).length;
  const all = passed === report.checks.length;
  const { totals, split } = report;
  return (
    <section
      className="grid gap-5 rounded-[14px] border border-line bg-surface p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)]"
      aria-labelledby="day-title"
    >
      <div className="grid content-start gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="day-title" className="text-[17px] font-bold">
            The day
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${
              all ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"
            }`}
          >
            {passed} of {report.checks.length} targets met
          </span>
        </div>
        <p className="font-display text-[44px] leading-none font-bold tracking-[-0.03em]">
          {kcal(totals.kcal)}
          <span className="ml-1.5 font-sans text-base font-medium tracking-normal text-muted">
            kcal
          </span>
        </p>
        <KcalGauge value={totals.kcal} />
        <p className="text-[12.5px] text-muted">
          Target {TARGETS.kcal.min}-{TARGETS.kcal.max} kcal
        </p>
        {exactGrams && (
          <p
            className="text-[12.5px] text-muted italic"
            title="No mix of household portions (cups, servings, 10 g steps) kept every check, so the amounts are the fitted grams."
          >
            Amounts not rounded to household portions
          </p>
        )}
      </div>

      <div className="grid min-w-0 content-start gap-3">
        <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
          Energy from protein / carbs / fat
        </h3>
        <MacroBar split={split} target={TARGETS.macros} tall />
        <dl className="grid grid-cols-3 gap-3">
          {MACROS.map(([key, label, color]) => {
            const off = Math.abs(split[key] - TARGETS.macros[key]) > TARGETS.macroTolerance;
            return (
              <div key={key} className="grid gap-0.5">
                <dt className="flex items-center gap-1.5 text-[12.5px] text-muted">
                  <i className={`size-2.5 rounded-xs ${color}`} />
                  {label}
                </dt>
                <dd className="text-lg font-semibold">{grams(totals[key])}</dd>
                <dd className={`text-[12.5px] ${off ? "font-semibold text-fail" : "text-muted"}`}>
                  {pct(split[key])} of {pct(TARGETS.macros[key])}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      <div className="grid min-w-0 content-start gap-2">
        <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
          Daily checks
        </h3>
        <ul className="grid gap-1.5">
          {report.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5">
              <Status pass={c.pass} />
              <div className="grid min-w-0 leading-tight">
                <span className="font-medium">{c.label}</span>
                <span className={`text-[12.5px] ${c.pass ? "text-muted" : "text-fail"}`}>
                  {c.detail}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
