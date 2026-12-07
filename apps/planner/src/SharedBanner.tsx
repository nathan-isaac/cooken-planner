import {
  evaluateDay,
  MEALS,
  SLOT_NAME,
  TABLE,
  withSharedMeal,
  type Day,
  type Shared,
  type Slot,
} from "@cooken/plan";
import { useState } from "react";
import { SLOT_LABEL } from "./format.ts";

const button =
  "min-h-11 cursor-pointer rounded-lg border px-3.5 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A plan opened from a shared link: what it holds, what was left out, how it measures up, and
 * Load or Dismiss. Loading replaces the day (or one meal), undoable; nothing changes before.
 */
export function SharedBanner({
  shared,
  day,
  onLoad,
  onDismiss,
}: {
  shared: Shared;
  day: Day;
  onLoad: (day: Day, message: string) => void;
  onDismiss: () => void;
}) {
  const [slot, setSlot] = useState<Slot>(
    shared.ok && shared.kind === "meal" ? shared.meal.slot : "breakfast",
  );
  if (!shared.ok)
    return (
      <Frame tone="fail" title="This shared link can't be opened" onDismiss={onDismiss}>
        <p>{shared.reason}</p>
      </Frame>
    );
  const next =
    shared.kind === "day" ? shared.day : withSharedMeal(day, slot, shared.meal, shared.adhoc);
  const report = evaluateDay(next, MEALS, TABLE);
  const off = report.checks.filter((c) => !c.pass);
  const names =
    shared.kind === "day"
      ? shared.day.meals
          .map((m) => ("link" in m ? null : m.name))
          .filter(Boolean)
          .join(" · ")
      : shared.meal.name;
  const slots: Slot[] = ["breakfast", "lunch", "extra"];
  return (
    <Frame
      tone="info"
      title={shared.kind === "day" ? `Shared day: ${names}` : `Shared meal: ${names}`}
      onDismiss={onDismiss}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {shared.kind === "meal" && (
            <>
              <label htmlFor="shared-slot" className="text-[13px] text-muted">
                Load as
              </label>
              <select
                id="shared-slot"
                value={slot}
                onChange={(e) => setSlot(e.target.value as Slot)}
                className="min-h-11 cursor-pointer rounded-lg border border-line bg-surface px-3 py-2 pointer-coarse:text-base"
              >
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABEL[s]}
                  </option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            className={`${button} border-accent bg-accent text-accent-ink hover:brightness-110`}
            onClick={() =>
              onLoad(
                next,
                shared.kind === "day"
                  ? "Loaded the shared day; Undo brings yours back."
                  : `Loaded ${shared.meal.name} as ${SLOT_NAME[slot]}; Balance the day to fit the rest around it.`,
              )
            }
          >
            {shared.kind === "day" ? "Load this day" : "Load this meal"}
          </button>
        </div>
      }
    >
      <p>
        {shared.kind === "day"
          ? "Loading it replaces your day (Undo brings yours back)."
          : `Loading it replaces your ${SLOT_NAME[slot]} (Undo brings it back).`}
        {off.length > 0 &&
          ` As shared, ${off.map((c) => (c.id === "realistic" ? "a meal is not realistic" : c.label)).join(", ")}: Balance can fix most of it.`}
      </p>
      {shared.dropped.length > 0 && (
        <p>Left out (not in this planner's data): {shared.dropped.join("; ")}.</p>
      )}
    </Frame>
  );
}

function Frame({
  tone,
  title,
  action,
  onDismiss,
  children,
}: {
  tone: "info" | "fail";
  title: string;
  action?: React.ReactNode;
  onDismiss: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label="Shared plan"
      className={`grid gap-2 rounded-[14px] border p-4 text-[13.5px] ${
        tone === "fail" ? "border-fail/40 bg-fail-bg text-fail" : "border-accent bg-surface"
      }`}
    >
      <h2 className="text-[17px] font-bold">{title}</h2>
      <div className="grid gap-1 text-muted">{children}</div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {action}
        <button
          type="button"
          className={`${button} border-line hover:border-accent hover:text-accent`}
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
