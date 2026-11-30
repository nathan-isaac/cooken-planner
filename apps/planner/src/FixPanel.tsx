import { TABLE, TARGETS, type DayGap, type Fix, type Suggestion } from "@cooken/plan";
import { Status } from "./Status.tsx";
import { kcal, ratio } from "./format.ts";

const SLOT: Record<Fix["slot"], string> = { breakfast: "Breakfast", lunch: "Lunch" };
const KIND: Record<Fix["kind"], string> = {
  adjust: "Adjust",
  remove: "Remove",
  add: "Add",
  swap: "Swap",
};
const MACRO_LABEL = { protein: "Protein", carbs: "Carbs", fat: "Fat" } as const;
const MACRO_DOT = { protein: "bg-protein", carbs: "bg-carbs", fat: "bg-fat" } as const;

const name = (id: string) => TABLE.get(id)?.name ?? id;
const signed = (n: number, unit: string) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(Math.round(n))} ${unit}`;

/** The change in words, e.g. "Olive oil, extra virgin 47 → 32 g". */
export function describeFix(fix: Fix): string {
  switch (fix.kind) {
    case "adjust":
      return `${name(fix.ingredient)} ${fix.from} → ${fix.to} g`;
    case "remove":
      return `${name(fix.ingredient)} (${fix.from} g)`;
    case "add":
      return `${name(fix.ingredient)} ${fix.to} g`;
    case "swap":
      return `${name(fix.ingredient)} (${fix.from} g) for ${name(fix.replacement)} ${fix.to} g`;
  }
}

function GapChip({
  label,
  text,
  off,
  dot,
}: {
  label: string;
  text: string;
  off: boolean;
  dot?: string;
}) {
  return (
    <li
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12.5px] ${
        off ? "border-fail/40 bg-fail-bg text-fail" : "border-line text-muted"
      }`}
    >
      {dot && <i className={`size-2 rounded-xs ${dot}`} aria-hidden="true" />}
      <span className="font-semibold">{label}</span> {text}
    </li>
  );
}

/**
 * When the day is off target: the gap per macro and kcal, and ranked single
 * changes that close it, each with the day it leads to and one click to apply.
 */
export function FixPanel({
  gap,
  suggestions,
  onApply,
}: {
  gap: DayGap;
  suggestions: readonly Suggestion[];
  onApply: (s: Suggestion) => void;
}) {
  return (
    <section
      className="grid gap-4 rounded-[14px] border border-fail/40 bg-surface p-5"
      aria-labelledby="fix-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="fix-title" className="text-[17px] font-bold">
          What to change
        </h2>
        <ul className="flex flex-wrap gap-1.5" aria-label="Gap to the targets">
          <GapChip
            label="kcal"
            text={
              gap.kcal.off
                ? `${signed(gap.kcal.delta, "")}to ${TARGETS.kcal.min}-${TARGETS.kcal.max}`
                : "ok"
            }
            off={gap.kcal.off}
          />
          {gap.macros.map((m) => (
            <GapChip
              key={m.macro}
              label={MACRO_LABEL[m.macro]}
              dot={MACRO_DOT[m.macro]}
              text={m.off ? signed(m.delta, "g") : "ok"}
              off={m.off}
            />
          ))}
        </ul>
      </div>

      {suggestions.length === 0 ? (
        <p className="text-muted">
          No single change gets there. Try Balance the day, or unlock a meal so it can change.
        </p>
      ) : (
        <ol className="grid">
          {suggestions.map((s, i) => (
            <li
              key={`${s.fix.kind}-${s.fix.slot}-${s.fix.ingredient}-${i}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-[1_1_260px] items-baseline gap-2">
                <span className="w-16 flex-none text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                  {KIND[s.fix.kind]}
                </span>
                <span className="min-w-0">
                  <span className="text-muted">{SLOT[s.fix.slot]} · </span>
                  {describeFix(s.fix)}
                </span>
              </div>
              <div className="flex flex-none items-center gap-3">
                <span className="flex items-center gap-1.5 text-[12.5px] text-muted tabular-nums">
                  {kcal(s.totals.kcal)} kcal · {ratio(s.split)}
                  {s.fixes ? <Status pass /> : <span className="italic">closer</span>}
                </span>
                <button
                  type="button"
                  className="cursor-pointer rounded-lg border border-accent px-3 py-1 font-semibold text-accent hover:bg-accent hover:text-accent-ink"
                  onClick={() => onApply(s)}
                  aria-label={`Apply: ${KIND[s.fix.kind]} ${SLOT[s.fix.slot]} ${describeFix(s.fix)}`}
                >
                  Apply
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
