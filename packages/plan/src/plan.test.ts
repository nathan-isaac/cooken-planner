import { describe, expect, it } from "vite-plus/test";
import {
  autoFillWeek,
  DAYS,
  DEFAULT_SLOT_TARGETS,
  evaluateMeal,
  evaluateWeek,
  emptyWeek,
  fitMeal,
  MEALS,
  TABLE,
  type Week,
} from "./index.ts";

const failing = (week: Week) =>
  evaluateWeek(week, TABLE)
    .rules.filter((r) => !r.pass)
    .map((r) => r.id);

const fresh = () => structuredClone(autoFillWeek(MEALS, TABLE));
const dayWith = (week: Week, tag: "chicken" | "fish") =>
  DAYS.find((d) => week[d].lunch?.items.some((p) => TABLE.get(p.ingredient)?.tags?.includes(tag)))!;

describe("auto-fill", () => {
  it.each([0, 1, 2, 3, 4, 5, 6])("variant %i passes every weekly rule", (variant) => {
    expect(failing(autoFillWeek(MEALS, TABLE, DEFAULT_SLOT_TARGETS, variant))).toEqual([]);
  });

  it("fits every meal on the list to its slot target", () => {
    for (const template of MEALS) {
      const target = DEFAULT_SLOT_TARGETS[template.slot];
      const { totals, split } = evaluateMeal(fitMeal(template, target, TABLE), TABLE);
      expect(Math.abs(totals.kcal - target.kcal), template.id).toBeLessThanOrEqual(15);
      for (const m of ["protein", "carbs", "fat"] as const)
        expect(Math.abs(split[m] - target.split[m]), `${template.id} ${m}`).toBeLessThanOrEqual(
          0.012,
        );
    }
  });
});

describe("meal totals", () => {
  it("sums grams times per-100 g values", () => {
    const egg = TABLE.get("egg")!.per100g;
    const walnut = TABLE.get("walnuts")!.per100g;
    const report = evaluateMeal(
      {
        template: "t",
        name: "t",
        items: [
          { ingredient: "egg", grams: 100 },
          { ingredient: "walnuts", grams: 50 },
        ],
      },
      TABLE,
    );
    expect(report.totals.kcal).toBeCloseTo(egg.kcal + walnut.kcal / 2);
    expect(report.totals.protein).toBeCloseTo(egg.protein + walnut.protein / 2);
    expect(report.eggs).toBe(2);
  });
});

describe("weekly rules", () => {
  it("an empty week misses the two meals a day", () => {
    expect(failing(emptyWeek())).toContain("two-meals");
  });

  it("Wednesday breakfast must be a shake", () => {
    const week = fresh();
    week.wed.breakfast = week.mon.breakfast;
    expect(failing(week)).toContain("wed-shake");
  });

  it("more than 3 eggs in a meal fails", () => {
    const week = fresh();
    week.mon.breakfast!.items.find((p) => p.ingredient === "egg")!.grams = 200;
    expect(failing(week)).toContain("egg-max");
  });

  it("an egg day without eggs fails", () => {
    const week = fresh();
    week.thu.breakfast = week.sat.breakfast;
    expect(failing(week)).toContain("egg-days");
  });

  it("chicken twice, or on a disallowed day, fails", () => {
    const twice = fresh();
    const chickenDay = dayWith(twice, "chicken");
    twice.sat.lunch = twice[chickenDay].lunch;
    expect(failing(twice)).toContain("chicken-once");

    const moved = fresh();
    moved.mon.lunch = moved[chickenDay].lunch;
    moved[chickenDay].lunch = moved.sat.lunch;
    expect(failing(moved)).toContain("chicken-once");
  });

  it("fish on Monday fails", () => {
    const week = fresh();
    const fishDay = dayWith(week, "fish");
    week.mon.lunch = week[fishDay].lunch;
    week[fishDay].lunch = week.sat.lunch;
    expect(failing(week)).toContain("fish-once");
  });

  it("a day without walnuts fails and names the day", () => {
    const week = fresh();
    week.tue.breakfast!.items = week.tue.breakfast!.items.filter((p) => p.ingredient !== "walnuts");
    const rule = evaluateWeek(week, TABLE).rules.find((r) => r.id === "daily-walnuts")!;
    expect(rule.pass).toBe(false);
    expect(rule.detail).toContain("Tue");
  });

  it("one breakfast bigger than the rest breaks equal breakfasts", () => {
    const week = fresh();
    week.sun.breakfast!.items.push({ ingredient: "olive-oil-ev", grams: 10 });
    expect(failing(week)).toContain("same-breakfast");
  });
});
