import { filterSections, type Ingredient, type MacroSection } from "@cooken/plan";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

interface Props {
  id: string;
  label: string;
  sections: readonly MacroSection[];
  onAdd: (ingredientId: string) => void;
}

/**
 * "+ Add an ingredient": a searchable combobox (ARIA 1.2 combobox + grouped
 * listbox). Typing filters, arrows move, Enter adds, Esc closes. Focus stays in
 * the box after adding, so several ingredients can go in one after another.
 */
export function IngredientPicker({ id, label, sections, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const shown = useMemo(() => filterSections(sections, query), [sections, query]);
  const options = useMemo(() => shown.flatMap((s) => s.ingredients), [shown]);
  const current: Ingredient | undefined = options[Math.min(active, options.length - 1)];
  const optionId = (ing: Ingredient) => `${id}-opt-${ing.id}`;
  const listId = `${id}-list`;

  useEffect(() => {
    if (!open || !current) return;
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(current))}`)
      ?.scrollIntoView({ block: "nearest" });
  });

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };
  const add = (ing: Ingredient) => {
    onAdd(ing.id);
    setQuery("");
    setActive(0);
  };
  const move = (by: number) => {
    if (!open) return setOpen(true);
    if (options.length)
      setActive((a) => (Math.min(a, options.length - 1) + by + options.length) % options.length);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Home: () => open && setActive(0),
      End: () => open && setActive(options.length - 1),
      Enter: () => open && current && add(current),
      Escape: () => (open ? close() : setQuery("")),
    };
    const run = keys[e.key];
    if (!run || ((e.key === "Home" || e.key === "End") && !open)) return;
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
        aria-activedescendant={open && current ? optionId(current) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={open ? "Type to search ingredients" : "+ Add an ingredient"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
        className={`w-full rounded-lg border border-dashed bg-surface px-3 py-2 placeholder:text-muted ${
          open ? "border-accent border-solid" : "cursor-pointer border-line"
        }`}
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-lg shadow-black/10"
          // Keep focus in the input when choosing with the mouse.
          onMouseDown={(e) => e.preventDefault()}
        >
          {shown.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-muted">
              No ingredient matches “{query.trim()}”
            </li>
          )}
          {shown.map((section) => (
            <li key={section.group} role="presentation">
              <div
                id={`${id}-group-${section.group}`}
                className="sticky top-0 bg-surface px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase"
              >
                {section.label}
              </div>
              <ul role="group" aria-labelledby={`${id}-group-${section.group}`}>
                {section.ingredients.map((ing) => {
                  const isActive = ing === current;
                  return (
                    <li
                      key={ing.id}
                      id={optionId(ing)}
                      role="option"
                      aria-selected={isActive}
                      onMouseMove={() => setActive(options.indexOf(ing))}
                      onClick={() => add(ing)}
                      className={`flex cursor-pointer justify-between gap-3 px-3 py-1.5 ${
                        isActive ? "bg-surface-2 text-accent" : ""
                      }`}
                    >
                      <span className="truncate">{ing.name}</span>
                      <span className="shrink-0 text-[12px] text-muted">
                        {Math.round(ing.per100g.kcal)} kcal/100 g
                      </span>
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
