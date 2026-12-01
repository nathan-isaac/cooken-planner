import type { MacroSplit } from "@cooken/plan";
import { pct } from "./format.ts";

/** Stacked protein / carbs / fat energy shares, with ticks at the target split. */
/** Exact widths, so the three shares always fill the bar (rounded ones can leave a gap). */
const width = (share: number) => ({ width: `${share * 100}%` });

export function MacroBar({
  split,
  target,
  tall = false,
}: {
  split: MacroSplit;
  target?: MacroSplit;
  tall?: boolean;
}) {
  const empty = split.protein + split.carbs + split.fat === 0;
  return (
    <div
      className={`relative flex min-w-15 flex-1 rounded bg-surface-2 ${tall ? "h-3.5" : "h-2"}`}
      role="img"
      aria-label={`Protein ${pct(split.protein)}, carbs ${pct(split.carbs)}, fat ${pct(split.fat)}`}
    >
      {!empty && (
        <>
          <span className="rounded-l bg-protein" style={width(split.protein)} />
          <span className="bg-carbs" style={width(split.carbs)} />
          <span className="rounded-r bg-fat" style={width(split.fat)} />
        </>
      )}
      {target &&
        [target.protein, target.protein + target.carbs].map((at) => (
          <i
            key={at}
            className="absolute -inset-y-[3px] -ml-px w-0.5 rounded-xs bg-ink"
            style={{ left: pct(at) }}
          />
        ))}
    </div>
  );
}
