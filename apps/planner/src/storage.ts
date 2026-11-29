import { MEALS, restoreDay, TABLE, type SavedDay } from "@cooken/plan";

const KEY = "cooken-planner:day:v1";

/** The day the user is editing, kept in this browser between reloads. */
export function loadDay(): SavedDay | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? restoreDay(JSON.parse(raw), MEALS, TABLE) : null;
  } catch {
    return null;
  }
}

export function saveDay(saved: SavedDay): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage can be unavailable (private mode); the plan still works for this session.
  }
}
