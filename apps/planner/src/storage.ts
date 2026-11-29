import type { Week } from "@cooken/plan";

const KEY = "cooken-planner:week:v1";

/** The week the user is editing, kept in this browser between reloads. */
export function loadWeek(): Week | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Week) : null;
  } catch {
    return null;
  }
}

export function saveWeek(week: Week): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(week));
  } catch {
    // Storage can be unavailable (private mode); the plan still works for this session.
  }
}
