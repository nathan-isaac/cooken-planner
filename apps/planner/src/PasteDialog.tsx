import {
  evaluateDay,
  household,
  isLinked,
  mealIn,
  MEALS,
  owners,
  readAnswer,
  TABLE,
  type Day,
  type DayReport,
  type Meal,
  type Pasted,
  type Slot,
} from "@cooken/plan";
import { useEffect, useRef, useState } from "react";
import { householdAmount, kcal, ratio, SLOT_LABEL } from "./format.ts";
import { Status } from "./Status.tsx";

type Accepted = Extract<Pasted, { ok: true }>;

const nameOf = (id: string) => TABLE.get(id)?.name ?? id;
const gramsOf = (meal: Meal | undefined) =>
  new Map(meal?.items.map((p) => [p.ingredient, p.grams]));

function MealRows({ title, meal }: { title: string; meal: Meal | undefined }) {
  return (
    <div className="grid min-w-0 grid-cols-1 content-start gap-1.5">
      <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{title}</h3>
      <p className="truncate font-display text-lg font-medium">{meal?.name ?? "Nothing yet"}</p>
      <ul className="grid grid-cols-1">
        {meal?.items.map((p) => {
          const portion = household(p, TABLE);
          return (
            <li
              key={p.ingredient}
              className="flex items-baseline justify-between gap-3 border-t border-line py-1"
            >
              <span className="min-w-0 truncate">{nameOf(p.ingredient)}</span>
              <span className="flex-none text-right tabular-nums whitespace-nowrap">
                {portion && (
                  <span className="mr-1.5 text-[11.5px] text-muted">
                    {householdAmount(portion)}
                  </span>
                )}
                {Math.round(p.grams)} g
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Rows of the other meals the refit moved, e.g. "Soy milk 425 → 400 g". */
function refitted(before: Day, after: Day, slot: Slot) {
  return owners(after)
    .filter((p) => p.slot !== slot)
    .flatMap(({ slot: other, meal }) => {
      const old = gramsOf(mealIn(before, other));
      const moved = meal.items
        .filter((p) => old.has(p.ingredient) && old.get(p.ingredient) !== p.grams)
        .map(
          (p) =>
            `${nameOf(p.ingredient)} ${Math.round(old.get(p.ingredient)!)} → ${Math.round(p.grams)} g`,
        );
      return moved.length ? [{ slot: other, moved }] : [];
    });
}

function DayChange({ before, after }: { before: DayReport; after: DayReport }) {
  const passed = (r: DayReport) => r.checks.filter((c) => c.pass).length;
  const changed = after.checks.filter(
    (c) => before.checks.find((b) => b.id === c.id)?.pass !== c.pass,
  );
  return (
    <div className="grid gap-2 rounded-lg bg-surface-2 px-3.5 py-3">
      <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">The day</h3>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 tabular-nums">
        <dt className="text-muted">kcal</dt>
        <dd>
          {kcal(before.totals.kcal)} → <strong>{kcal(after.totals.kcal)}</strong>
        </dd>
        <dt className="text-muted">P / C / F</dt>
        <dd>
          {ratio(before.split)} → <strong>{ratio(after.split)}</strong>
        </dd>
        <dt className="text-muted">Checks</dt>
        <dd>
          {passed(before)} → <strong>{passed(after)}</strong> of {after.checks.length} met
        </dd>
      </dl>
      {changed.length > 0 && (
        <ul className="grid gap-1">
          {changed.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <Status pass={c.pass} />
              <span className="min-w-0">
                {c.label}: <span className={c.pass ? "text-muted" : "text-fail"}>{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Preview({ day, slot, result }: { day: Day; slot: Slot; result: Accepted }) {
  const before = evaluateDay(day, MEALS, TABLE);
  const after = evaluateDay(result.day, MEALS, TABLE);
  const others = refitted(day, result.day, slot);
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MealRows title="Now" meal={mealIn(day, slot)} />
        <MealRows title="Pasted, fitted by the planner" meal={mealIn(result.day, slot)} />
      </div>
      <DayChange before={before} after={after} />
      {others.map(({ slot: other, moved }) => (
        <p key={other} className="text-[12.5px] text-muted">
          <span className="font-semibold">{SLOT_LABEL[other]} re-fitted:</span> {moved.join(", ")}
        </p>
      ))}
    </div>
  );
}

const button =
  "min-h-11 cursor-pointer rounded-lg border px-3.5 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Paste an AI's answer for one meal: the planner reads it strictly, shows
 * every problem, or a preview of the meal and the day it leads to, to accept
 * (undoable) or cancel.
 */
export function PasteDialog({
  day,
  slot,
  onAccept,
  onClose,
}: {
  day: Day;
  slot: Slot;
  onAccept: (result: Accepted) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  /** The checked answer and the day it was checked against: a preview only holds for that day. */
  const [checked, setChecked] = useState<{ day: Day; result: Pasted } | null>(null);
  const result = checked?.day === day ? checked.result : null;
  const id = "paste";
  const copy = day.meals.some((m) => m.slot === slot && isLinked(m));
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(720px,calc(100vw-32px))] overflow-y-auto max-sm:mt-[max(16px,env(safe-area-inset-top,0px))] max-sm:mb-auto rounded-[14px] border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <form
        method="dialog"
        className="grid grid-cols-1 gap-4 p-5"
        onSubmit={(e) => {
          // Check first; once the preview is shown, submitting accepts it and closes.
          if (result?.ok) onAccept(result);
          else {
            e.preventDefault();
            setChecked({ day, result: readAnswer(text, day, slot, MEALS, TABLE) });
          }
        }}
      >
        <header className="flex items-baseline justify-between gap-3">
          <h2 id={`${id}-title`} className="text-[17px] font-bold">
            Paste an AI answer · {SLOT_LABEL[slot]}
          </h2>
          <button
            type="button"
            className="grid size-7 flex-none cursor-pointer place-items-center rounded-md text-lg pointer-coarse:-my-2 pointer-coarse:size-11 leading-none text-muted hover:bg-surface-2 hover:text-ink"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            ×
          </button>
        </header>
        <p className="text-[12.5px] text-muted">
          Paste the AI's reply to the copied prompt. The planner checks it, sets every amount itself
          and re-fits the day; nothing changes until you accept.
          {copy && " This meal is a copy now: the pasted meal replaces it here only."}
        </p>
        <label htmlFor={`${id}-text`} className="sr-only">
          The AI's answer
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setChecked(null);
          }}
          rows={7}
          spellCheck={false}
          placeholder='{"v": 1, "dayHash": "…", "name": "…", "items": [ … ]}'
          className="min-h-28 w-full resize-y rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[12.5px] leading-5 pointer-coarse:text-base focus:border-accent focus:outline-none"
        />
        {result && !result.ok && (
          <div role="alert" className="rounded-lg bg-fail-bg px-3.5 py-2.5 text-[12.5px] text-fail">
            <p className="font-semibold">The answer can't be used as it is</p>
            <ul className="list-disc pl-4">
              {result.errors.map((e, i) => (
                <li key={`${e.kind}-${i}`}>{e.detail}</li>
              ))}
            </ul>
          </div>
        )}
        {result?.ok && <Preview day={day} slot={slot} result={result} />}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={`${button} border-line hover:border-accent hover:text-accent`}
            onClick={() => ref.current?.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`${button} border-accent bg-accent text-accent-ink hover:brightness-110`}
            disabled={!text.trim()}
          >
            {result?.ok ? "Accept" : "Check answer"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
