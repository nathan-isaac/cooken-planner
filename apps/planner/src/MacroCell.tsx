import type { Nutrients } from "@cooken/plan";

export interface MacroColumn {
  key: "protein" | "carbs" | "fat" | "fiber";
  label: string;
  short: string;
  /** CSS color of the macro. */
  color: string;
  /** Container widths at which the column shows (narrower cards show a line under the name). */
  show: string;
}

export const MACRO_COLUMNS: readonly MacroColumn[] = [
  {
    key: "protein",
    label: "Protein",
    short: "P",
    color: "var(--protein)",
    show: "hidden @md:table-cell",
  },
  {
    key: "carbs",
    label: "Carbs",
    short: "C",
    color: "var(--carbs)",
    show: "hidden @md:table-cell",
  },
  { key: "fat", label: "Fat", short: "F", color: "var(--fat)", show: "hidden @md:table-cell" },
  {
    key: "fiber",
    label: "Fiber",
    short: "Fib",
    color: "var(--pass)",
    show: "hidden @xl:table-cell",
  },
];

export const round = (n: number) => `${Math.round(n)}`;

/** Strongest tint, for a row that holds all of the meal's grams of a macro. */
const MAX_TINT = 38;

/**
 * Grams of one macro in a row, tinted by the row's share of the meal's total
 * of that macro, so the rows that drive each macro stand out.
 */
export function MacroCell({
  column,
  grams,
  of,
}: {
  column: MacroColumn;
  grams: Nutrients[MacroColumn["key"]];
  of: number;
}) {
  const share = of > 0 ? grams / of : 0;
  return (
    <td
      className={`py-1 pl-2 text-right tabular-nums ${column.show}`}
      title={`${column.label} ${Math.round(grams * 10) / 10} g · ${Math.round(share * 100)}% of this meal's ${column.label.toLowerCase()}`}
    >
      <span
        className="inline-block min-w-7 rounded px-1 py-px"
        style={{
          background: `color-mix(in srgb, ${column.color} ${Math.round(share * MAX_TINT)}%, transparent)`,
        }}
      >
        {round(grams)}
      </span>
    </td>
  );
}
