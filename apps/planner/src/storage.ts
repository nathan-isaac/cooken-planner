import { encodeSaved, MEALS, openSaved, TABLE, type SavedDay, type Stored } from "@cooken/plan";

const KEY = "cooken-planner:day:v2";
/** Where days were kept before a day was a list of meals; read only while there is no v2 save. */
const OLD_KEY = "cooken-planner:day:v1";
/** Where a v2 save that no longer reads is kept, one key per save, never written over. */
const SET_ASIDE = "cooken-planner:day:unreadable:";

/** The day to open with; `unreadable` when the save no longer fits the data and was set aside. */
export interface Loaded {
  saved: SavedDay | null;
  unreadable: boolean;
}

/** False while a save that no longer reads could not be set aside: never write over it. */
let writable = true;

/** Keep the raw save under its own key, once (opening may run twice); false when storage refuses. */
function setAside(raw: string): boolean {
  try {
    const kept = Object.keys(localStorage).some(
      (k) => k.startsWith(SET_ASIDE) && localStorage.getItem(k) === raw,
    );
    if (!kept) localStorage.setItem(`${SET_ASIDE}${new Date().toISOString()}`, raw);
    return true;
  } catch {
    return false;
  }
}

/** The day the user is editing, kept in this browser between reloads. */
export function loadDay(): Loaded {
  let stored: Stored;
  try {
    stored = { current: localStorage.getItem(KEY), previous: localStorage.getItem(OLD_KEY) };
  } catch {
    return { saved: null, unreadable: false };
  }
  const loaded = openSaved(stored, MEALS, TABLE);
  if (loaded.unreadable && stored.current !== null) writable = setAside(stored.current);
  return loaded;
}

export function saveDay(saved: SavedDay): void {
  if (!writable) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(encodeSaved(saved, MEALS)));
  } catch {
    // Storage can be unavailable (private mode); the plan still works for this session.
  }
}
