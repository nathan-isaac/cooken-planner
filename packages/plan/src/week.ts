import type { Portion } from "./nutrition.ts";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];

export const DAY_NAMES: Record<Day, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export const SLOTS = ["breakfast", "lunch"] as const;
export type Slot = (typeof SLOTS)[number];

export type MealTag = "shake";

/** A planned meal: a template from the user's meal list, with its own grams. */
export interface Meal {
  template: string;
  name: string;
  tags?: MealTag[];
  items: Portion[];
}

export type DayPlan = Record<Slot, Meal | null>;
export type Week = Record<Day, DayPlan>;

export function emptyWeek(): Week {
  const week = {} as Week;
  for (const day of DAYS) week[day] = { breakfast: null, lunch: null };
  return week;
}
