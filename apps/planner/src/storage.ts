import { decodeSaved, encodeSaved, MEALS, TABLE, type SavedDay } from "@cooken/plan";

const KEY = "cooken-planner:day:v2";
/** Where days were kept before a day was a list of meals; read once, then left alone. */
const OLD_KEY = "cooken-planner:day:v1";

function read(key: string): SavedDay | null {
  const raw = localStorage.getItem(key);
  return raw ? decodeSaved(JSON.parse(raw), MEALS, TABLE) : null;
}

/** The day the user is editing, kept in this browser between reloads. */
export function loadDay(): SavedDay | null {
  try {
    return read(KEY) ?? read(OLD_KEY);
  } catch {
    return null;
  }
}

export function saveDay(saved: SavedDay): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(encodeSaved(saved)));
  } catch {
    // Storage can be unavailable (private mode); the plan still works for this session.
  }
}
