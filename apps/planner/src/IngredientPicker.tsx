import { filterSections, type Ingredient } from "@cooken/plan";
import { EstimateBadge } from "./EstimateBadge.tsx";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface PickerSection {
  key: string;
  label: string;
  ingredients: readonly Ingredient[];
}

interface Props {
  id: string;
  /** Accessible name of the box and its list. */
  label: string;
  sections: readonly PickerSection[];
  onPick: (ingredientId: string) => void;
  /** Right-hand detail for each option. */
  detail: (ingredient: Ingredient) => ReactNode;
  /**
   * "add": a dashed box that opens on focus and stays open after picking, so
   * several can be added in a row. "swap": opens focused, closes after a pick.
   */
  mode: "add" | "swap";
  placeholder: string;
  /** Swap mode: the picker was dismissed or used. */
  onClose?: () => void;
}

interface Option {
  section: string;
  ingredient: Ingredient;
}

/**
 * A searchable ingredient combobox (ARIA 1.2 combobox with a grouped listbox).
 * Typing filters by name or alias, forgiving typos (see filterSections); arrows
 * move, Enter picks, Esc closes.
 * Nothing is highlighted until the user types, uses the arrows or hovers, so a
 * stray Enter never picks for them.
 */
export function IngredientPicker({
  id,
  label,
  sections,
  onPick,
  detail,
  mode,
  placeholder,
  onClose,
}: Props) {
  const [open, setOpen] = useState(mode === "swap");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = `${id}-list`;

  const shown = useMemo(() => filterSections(sections, query), [sections, query]);
  const options: Option[] = useMemo(
    () => shown.flatMap((s) => s.ingredients.map((ingredient) => ({ section: s.key, ingredient }))),
    [shown],
  );
  const current = active >= 0 ? options[active] : undefined;
  const optionId = (o: Option) => `${id}-opt-${o.section}-${o.ingredient.id}`;

  const currentId = open && current ? optionId(current) : undefined;
  useEffect(() => {
    if (currentId)
      listRef.current
        ?.querySelector(`#${CSS.escape(currentId)}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(-1);
    onClose?.();
  };
  const pick = (o: Option) => {
    onPick(o.ingredient.id);
    if (mode === "swap") return close();
    setQuery("");
    setActive(-1);
  };
  const move = (by: number) => {
    if (!open) return setOpen(true);
    const n = options.length;
    if (n) setActive((a) => (a < 0 ? (by > 0 ? 0 : n - 1) : (a + by + n) % n));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter that confirms an input-method composition belongs to the IME.
    if (e.nativeEvent.isComposing) return;
    const keys: Record<string, () => void> = open
      ? {
          ArrowDown: () => move(1),
          ArrowUp: () => move(-1),
          Home: () => setActive(options.length ? 0 : -1),
          End: () => setActive(options.length - 1),
          Enter: () => current && pick(current),
          Escape: close,
        }
      : { ArrowDown: () => move(1), ArrowUp: () => move(-1) };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={currentId}
        autoComplete="off"
        spellCheck={false}
        autoFocus={mode === "swap"}
        placeholder={open && mode === "add" ? "Type to search ingredients" : placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(e.target.value.trim() ? 0 : -1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
        className={`w-full rounded-lg border bg-surface px-3 py-2 placeholder:text-muted pointer-coarse:min-h-11 pointer-coarse:text-base ${
          open ? "border-accent" : "cursor-pointer border-dashed border-line"
        }`}
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-lg shadow-black/10"
          // Keep focus in the input when choosing with the mouse.
          onMouseDown={(e) => e.preventDefault()}
        >
          {shown.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-muted">
              No ingredient matches “{query.trim()}”
            </li>
          )}
          {shown.map((section) => (
            <li key={section.key} role="presentation">
              <div
                id={`${id}-group-${section.key}`}
                className="sticky top-0 bg-surface px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
              >
                {section.label}
              </div>
              <ul role="group" aria-labelledby={`${id}-group-${section.key}`}>
                {section.ingredients.map((ingredient) => {
                  const index = options.findIndex(
                    (o) => o.section === section.key && o.ingredient === ingredient,
                  );
                  const option = options[index];
                  if (!option) return null;
                  const isActive = index === active;
                  return (
                    <li
                      key={ingredient.id}
                      id={optionId(option)}
                      role="option"
                      aria-selected={isActive}
                      onMouseMove={() => setActive(index)}
                      onClick={() => pick(option)}
                      className={`flex cursor-pointer justify-between gap-3 px-3 py-1.5 pointer-coarse:min-h-11 pointer-coarse:items-center ${
                        isActive ? "bg-surface-2 text-accent" : ""
                      }`}
                    >
                      <span className="flex min-w-0 items-center">
                        <span className="truncate">{ingredient.name}</span>
                        {ingredient.estimate && <EstimateBadge why={ingredient.estimate} />}
                      </span>
                      <span className="shrink-0 text-[12px] text-muted">{detail(ingredient)}</span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
