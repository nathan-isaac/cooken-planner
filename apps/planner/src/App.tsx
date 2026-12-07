import {
  addMeal,
  balanceDay,
  batchedSlots,
  buildPrompt,
  chooseMeal,
  EMPTY_DAY,
  fixDay,
  evaluateDay,
  generateDay,
  linkMeal,
  mealIn,
  newDay,
  MEALS,
  openShared,
  owners,
  planned as eaten,
  removeMeal,
  setItems,
  setLocked,
  setRowLocked,
  shareDay,
  shareMeal,
  SLOT_NAME,
  slotsOf,
  swapInDay,
  snapDay,
  swapMeal,
  TABLE,
  unlinkMeal,
  TARGETS,
  templatesOf,
  type Day,
  type Meal,
  type SavedDay,
  type Shared,
  type Suggestion,
  type Slot,
} from "@cooken/plan";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DaySummary } from "./DaySummary.tsx";
import { describeFix, FixPanel } from "./FixPanel.tsx";
import { MealCard } from "./MealCard.tsx";
import { PasteDialog } from "./PasteDialog.tsx";
import { ShareDialog } from "./ShareDialog.tsx";
import { SharedBanner } from "./SharedBanner.tsx";
import { loadDay, saveDay } from "./storage.ts";

/** A day the planner fitted, on household portions where they keep every check. */
const fittedDay = (day: Day): SavedDay => ({ ...snapDay(day, MEALS, TABLE), fitted: true });

const freshDay = () => fittedDay(generateDay(EMPTY_DAY, MEALS, TABLE));

/** How many steps Undo can go back. */
const HISTORY = 100;

const isTyping = (el: Element | null) =>
  el instanceof HTMLInputElement ||
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement;

export function App() {
  const [loaded] = useState(loadDay);
  const [saved, setSaved] = useState<SavedDay>(() => loaded.saved ?? freshDay());
  /** The saved day no longer read and was set aside: say so until dismissed. */
  const [setAside, setSetAside] = useState(loaded.unreadable);
  const [past, setPast] = useState<SavedDay[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  /** The slot an AI answer is being pasted into. */
  const [pasting, setPasting] = useState<Slot | null>(null);
  /** A link being shared: its title and the link, once made. */
  const [sharing, setSharing] = useState<{ title: string; link: Promise<string> } | null>(null);
  /** A plan opened from a shared link, waiting to be loaded or dismissed. */
  const [incoming, setIncoming] = useState<{ hash: string; shared: Shared } | null>(null);
  const { day, fitted } = saved;
  const report = useMemo(() => evaluateDay(day, MEALS, TABLE), [day]);
  const fixes = useMemo(() => fixDay(day, MEALS, TABLE), [day]);
  useEffect(() => saveDay(saved), [saved]);

  // A shared link (#v1.…) opens as a banner to load or dismiss; the saved day stays until then.
  useEffect(() => {
    const read = () => {
      const hash = location.hash;
      if (!/^#v\d+\./.test(hash)) return;
      // A later link wins: a slower read of an earlier one is dropped.
      void openShared(hash, MEALS, TABLE).then((s) => {
        if (location.hash === hash) setIncoming({ hash, shared: s });
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  /** Done with a shared link: take it out of the address, so a reload opens the planner as it is. */
  const closeShared = () => {
    history.replaceState(null, "", location.pathname + location.search);
    setIncoming(null);
  };
  const linkTo = (fragment: string) => `${location.origin}${location.pathname}#${fragment}`;
  /** Open a dialog: a notice from before would only sit over it, so it goes. */
  const openDialog = () => setNotice(null);
  const share = (title: string, fragment: Promise<string | null>) => {
    openDialog();
    setSharing({
      title,
      link: fragment.then((f) => {
        if (!f) throw new Error("nothing to share");
        return linkTo(f);
      }),
    });
  };

  /** Every change goes through here, so Undo can step back through all of them. */
  const commit = (next: Partial<SavedDay>, message: string | null = null) => {
    setPast((p) => [...p.slice(-(HISTORY - 1)), saved]);
    setSaved({ ...saved, ...next });
    setNotice(message);
  };
  const planned = (next: Day, message: string | null = null) => commit(fittedDay(next), message);
  const undo = useCallback(() => {
    const previous = past.at(-1);
    if (!previous) return;
    setPast(past.slice(0, -1));
    setSaved(previous);
    setNotice(null);
  }, [past]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Inputs keep their own text undo.
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      // A dialog owns the keyboard: the day behind it stays as it is.
      if (pasting || sharing || isTyping(document.activeElement)) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, pasting, sharing]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const editItems = (slot: Slot, items: Meal["items"]) =>
    commit({ day: setItems(day, slot, items), fitted: false });
  const swapItem = (slot: Slot, index: number, to: string) => {
    const from = mealIn(day, slot)?.items[index];
    const result = swapInDay(day, fitted, slot, index, to, MEALS, TABLE);
    const next = result.refitted ? fittedDay(result.day) : { day: result.day, fitted: false };
    const name = (id: string | undefined) => (id ? (TABLE.get(id)?.name ?? id) : "");
    const grams = mealIn(next.day, slot)?.items[index]?.grams;
    commit(
      next,
      `Swapped ${name(from?.ingredient)} for ${name(to)} (${grams} g)` +
        (result.refitted ? "; the day was re-fitted around it." : "; nothing else changed."),
    );
  };
  /** Lock or unlock a row's amount: no grams change, so the day stays as fitted as it was. */
  const lockItem = (slot: Slot, index: number, locked: boolean) => {
    const name = TABLE.get(mealIn(day, slot)?.items[index]?.ingredient ?? "")?.name;
    commit(
      { day: setRowLocked(day, slot, index, locked) },
      locked ? `Locked ${name}: Balance keeps its grams.` : `Unlocked ${name}.`,
    );
  };
  const applyFix = (s: Suggestion) =>
    commit({ day: s.day, fitted: false }, `Applied: ${describeFix(s.fix)}.`);
  const allLocked = owners(day).every((p) => p.meal.locked);
  const slots = slotsOf(day);
  const hasExtra = slots.includes("extra");
  const meals = eaten(day);
  /** The other slots eating the same meal as `slot`. */
  const together = (slot: Slot) => {
    const meal = mealIn(day, slot);
    return meals.filter((p) => p.slot !== slot && p.meal === meal).map((p) => p.slot);
  };
  const sameAs = (slot: Slot) =>
    owners(day)
      .map((p) => p.slot)
      .filter((s) => s !== slot);
  const met = report.checks.every((c) => c.pass);
  const known = templatesOf(day, MEALS);
  const batch = batchedSlots(day, MEALS);

  return (
    <div className="mx-auto grid max-w-[1280px] gap-5 pt-[max(28px,env(safe-area-inset-top,0px))] pr-[max(16px,env(safe-area-inset-right,0px))] pb-[calc(48px+env(safe-area-inset-bottom,0px))] pl-[max(16px,env(safe-area-inset-left,0px))]">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-[30px] font-bold tracking-[-0.02em]">Cooken Planner</h1>
          <p className="mt-0.5 text-muted">
            One day, breakfast and lunch (a third meal if you like) · {TARGETS.kcal.min}-
            {TARGETS.kcal.max} kcal · 30/30/40 · all in grams
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="min-h-11 cursor-pointer rounded-full border border-line px-4 py-2.5 font-semibold hover:border-accent hover:text-accent"
            onClick={() => share("Share this day", shareDay(day))}
            title="A link to this day, to send or keep"
          >
            Share day
          </button>
          <button
            type="button"
            className="min-h-11 cursor-pointer rounded-full border border-line px-4 py-2.5 font-semibold hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink"
            disabled={past.length === 0}
            onClick={undo}
            title="Undo the last change (Ctrl+Z or ⌘Z)"
          >
            Undo
          </button>
          <button
            type="button"
            className={`min-h-11 cursor-pointer rounded-full border px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
              met
                ? "border-line hover:border-accent hover:text-accent"
                : "border-accent text-accent hover:bg-accent hover:text-accent-ink"
            }`}
            disabled={allLocked}
            onClick={() => planned(balanceDay(day, MEALS, TABLE))}
            title="Re-fit the grams of the unlocked meals to the daily targets"
          >
            Balance the day
          </button>
          <button
            type="button"
            className="min-h-11 cursor-pointer rounded-full bg-accent px-4 py-2.5 font-semibold text-accent-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={allLocked}
            onClick={() => planned(newDay(day, MEALS, TABLE))}
            title="Plan a different day, keeping locked meals"
          >
            New day
          </button>
        </div>
      </header>

      {incoming && (
        <SharedBanner
          key={incoming.hash}
          shared={incoming.shared}
          day={day}
          onLoad={(next, message) => {
            commit({ day: next, fitted: false }, message);
            closeShared();
          }}
          onDismiss={closeShared}
        />
      )}

      {setAside && (
        <p
          role="status"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[10px] border border-fail/40 bg-fail-bg px-4 py-2.5 text-[13.5px] text-fail"
        >
          <span>
            Your saved day no longer matches the meals or foods, so this is a new day. The old save
            is kept as a backup in this browser.
          </span>
          <button
            type="button"
            className="-my-2.5 min-h-11 min-w-11 cursor-pointer px-1 font-semibold underline underline-offset-2"
            onClick={() => setSetAside(false)}
          >
            Dismiss
          </button>
        </p>
      )}

      <DaySummary report={report} exactGrams={fitted && !saved.snapped} />

      {fixes && <FixPanel gap={fixes.gap} suggestions={fixes.suggestions} onApply={applyFix} />}

      <main className={`grid items-start gap-4 md:grid-cols-2 ${hasExtra ? "lg:grid-cols-3" : ""}`}>
        {slots.map((slot) => (
          <MealCard
            key={slot}
            slot={slot}
            meal={mealIn(day, slot) ?? null}
            link={meals.find((p) => p.slot === slot)?.link}
            together={together(slot)}
            sameAs={sameAs(slot)}
            report={report.meals[slot] ?? null}
            dayKcal={report.totals.kcal}
            batched={batch.includes(slot)}
            locked={mealIn(day, slot)?.locked ?? false}
            templates={known}
            onPick={(id) => {
              const template = known.find((t) => t.id === id);
              if (template) planned(chooseMeal(slot, template, day, MEALS, TABLE));
            }}
            onLink={(to) => planned(balanceDay(linkMeal(day, slot, to), MEALS, TABLE))}
            onUnlink={() => commit({ day: unlinkMeal(day, slot) })}
            onRemove={
              slot === "extra"
                ? () =>
                    planned(
                      balanceDay(removeMeal(day, slot), MEALS, TABLE),
                      "Took out the third meal; the day was re-fitted.",
                    )
                : undefined
            }
            onSwap={() => planned(swapMeal(slot, day, MEALS, TABLE))}
            onLock={(locked) => commit({ day: setLocked(day, slot, locked) })}
            onItems={(items) => editItems(slot, items)}
            onSwapItem={(index, to) => swapItem(slot, index, to)}
            onLockItem={(index, locked) => lockItem(slot, index, locked)}
            onShare={() => share(`Share this ${SLOT_NAME[slot]}`, shareMeal(day, slot))}
            onCopyPrompt={() => navigator.clipboard.writeText(buildPrompt(day, slot, MEALS, TABLE))}
            onPaste={() => {
              openDialog();
              setPasting(slot);
            }}
          />
        ))}
      </main>

      {!hasExtra && (
        <button
          type="button"
          className="min-h-11 cursor-pointer justify-self-start rounded-full border border-dashed border-line px-4 py-2 font-medium text-muted hover:border-accent hover:text-accent"
          onClick={() => planned(addMeal("extra", day, MEALS, TABLE))}
          title="Add a third meal and re-fit the day around it"
        >
          + Add a third meal
        </button>
      )}

      {sharing && (
        <ShareDialog title={sharing.title} link={sharing.link} onClose={() => setSharing(null)} />
      )}

      {pasting && (
        <PasteDialog
          day={day}
          slot={pasting}
          onAccept={(r) =>
            commit(
              { day: r.day, fitted: true, snapped: r.snapped },
              `Pasted ${r.template.name} as ${SLOT_NAME[pasting]}; the day was re-fitted.`,
            )
          }
          onClose={() => setPasting(null)}
        />
      )}

      <footer className="text-[12.5px] text-muted">
        Pick or swap a meal and the rest of the day is fitted around it; lock a meal to keep it as
        it is. To eat a meal twice, pick "Same as …": the copies share one set of amounts (and the
        day's walnuts split between them); Unlink to change one on its own. Swap an ingredient with
        ⇄: suggestions do the row's job (a liquid for a liquid at the same grams, else the same main
        macro) within the row's limits, and the day is re-fitted only if the meal is unlocked and
        you have not edited grams by hand. After hand edits, use Balance the day. To ask an AI for a
        new meal, Copy prompt, then Paste answer: the planner checks the reply, sets every amount
        itself and shows the day before you accept. Nutrition per 100 g from USDA FoodData Central
        (Statitrak's catalog) unless noted; hover an ingredient for its source.
      </footer>
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-[max(16px,env(safe-area-inset-left,0px))] pb-[calc(16px+env(safe-area-inset-bottom,0px))]"
      >
        {notice && (
          <p className="pointer-events-auto flex max-w-xl flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] bg-ink px-4 py-2.5 text-bg shadow-lg">
            <span>{notice}</span>
            <button
              type="button"
              className="-my-2.5 min-h-11 min-w-11 cursor-pointer px-1 font-semibold underline underline-offset-2"
              onClick={undo}
            >
              Undo
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
