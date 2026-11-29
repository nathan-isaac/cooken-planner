import type { DayPlan, Locks } from "@cooken/plan";

const KEY = "cooken-planner:day:v1";

export interface Saved {
  plan: DayPlan;
  locks: Locks;
}

/** The day the user is editing, kept in this browser between reloads. */
export function loadDay(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function saveDay(saved: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage can be unavailable (private mode); the plan still works for this session.
  }
}
