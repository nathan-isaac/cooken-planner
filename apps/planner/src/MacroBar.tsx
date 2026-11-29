import type { MacroSplit } from "@cooken/plan";
import { pct } from "./format.ts";

/** Stacked protein / carbs / fat energy shares, with ticks at the target split. */
export function MacroBar({ split, target }: { split: MacroSplit; target?: MacroSplit }) {
  const empty = split.protein + split.carbs + split.fat === 0;
  return (
    <div
      className="macro-bar"
      role="img"
      aria-label={`Protein ${pct(split.protein)}, carbs ${pct(split.carbs)}, fat ${pct(split.fat)}`}
    >
      {!empty && (
        <>
          <span className="seg protein" style={{ width: pct(split.protein) }} />
          <span className="seg carbs" style={{ width: pct(split.carbs) }} />
          <span className="seg fat" style={{ width: pct(split.fat) }} />
        </>
      )}
      {target && (
        <>
          <i className="tick" style={{ left: pct(target.protein) }} />
          <i className="tick" style={{ left: pct(target.protein + target.carbs) }} />
        </>
      )}
    </div>
  );
}
