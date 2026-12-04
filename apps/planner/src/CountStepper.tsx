import type { Count } from "@cooken/plan";

/**
 * The amount of a food that comes whole (eggs, tortillas): a count the user steps
 * between the food's bounds, never a part of one. Sized like the grams input
 * it replaces, so the column stays aligned.
 */
export function CountStepper({
  id,
  name,
  count,
  grams,
  disabled,
  onChange,
}: {
  id: string;
  name: string;
  count: Count;
  grams: number;
  disabled: boolean;
  onChange: (grams: number) => void;
}) {
  const n = Math.round(grams / count.per);
  const plural = (k: number) => `${k} ${count.unit}${k === 1 ? "" : "s"}`;
  const step = (k: number) => onChange(k * count.per);
  const button =
    "grid h-full w-5 cursor-pointer place-items-center rounded-[5px] text-muted hover:bg-surface hover:text-ink disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted";
  return (
    <span
      id={id}
      role="group"
      aria-label={`${name}, ${plural(n)}`}
      className={`inline-flex h-[26px] w-[68px] items-center justify-between rounded-md p-0.5 align-middle ${
        disabled ? "" : "bg-surface-2"
      }`}
    >
      {!disabled && (
        <button
          type="button"
          className={button}
          aria-label={`One ${count.unit} less`}
          disabled={n <= count.min}
          onClick={() => step(n - 1)}
        >
          −
        </button>
      )}
      <span
        className={`grow tabular-nums ${disabled ? "pr-[7px] text-right" : "text-center"}`}
        aria-hidden="true"
      >
        {n}
      </span>
      {!disabled && (
        <button
          type="button"
          className={button}
          aria-label={`One ${count.unit} more`}
          disabled={n >= count.max}
          onClick={() => step(n + 1)}
        >
          +
        </button>
      )}
    </span>
  );
}
