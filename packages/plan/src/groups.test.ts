import { describe, expect, it } from "vite-plus/test";
import { filterSections, groupByMacro, INGREDIENTS, TABLE } from "./index.ts";

const groups = groupByMacro(INGREDIENTS);
const groupOf = (id: string) => groups.find((g) => g.ingredients.some((i) => i.id === id))?.group;

describe("ingredients grouped by main macro", () => {
  it("lists protein, carbs, fat, then seasonings, each alphabetical, every ingredient once", () => {
    expect(groups.map((g) => g.label)).toEqual([
      "Protein",
      "Carbs",
      "Fat",
      "Seasonings (near-zero kcal)",
    ]);
    for (const g of groups) {
      const names = g.ingredients.map((i) => i.name);
      expect(names, g.label).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
    const ids = groups.flatMap((g) => g.ingredients.map((i) => i.id));
    expect(ids.toSorted()).toEqual(INGREDIENTS.map((i) => i.id).toSorted());
  });

  it("puts each ingredient under the macro that gives most of its kcal", () => {
    expect(groupOf("chicken-breast-roasted")).toBe("protein");
    expect(groupOf("seitan-homemade")).toBe("protein");
    expect(groupOf("brown-rice-cooked")).toBe("carbs");
    expect(groupOf("sugar")).toBe("carbs");
    // Liquid whey's few kcal come mostly from lactose.
    expect(groupOf("whey-liquid")).toBe("carbs");
    expect(groupOf("walnuts")).toBe("fat");
    expect(groupOf("olive-oil-ev")).toBe("fat");
    // Whole eggs get more of their kcal from fat than from protein.
    expect(groupOf("egg")).toBe("fat");
  });

  it("puts spices, baking powder, salt and fresh herbs under seasonings", () => {
    for (const id of ["cinnamon", "baking-powder", "salt", "basil", "dill", "cilantro"])
      expect(groupOf(id), id).toBe("seasoning");
  });
});

describe("filtering the grouped ingredients", () => {
  const ids = (q: string) =>
    filterSections(groups, q).flatMap((g) => g.ingredients.map((i) => i.id));
  const names = (q: string) =>
    filterSections(groups, q).flatMap((g) => g.ingredients.map((i) => i.name));

  it("matches anywhere in the name, ignoring case", () => {
    expect(names("rice")).toContain("Brown rice (jasmine), cooked");
    expect(names("RICE")).toEqual(names("rice"));
    expect(names("rice").every((n) => n.toLowerCase().includes("rice"))).toBe(true);
  });

  it("finds an ingredient by another name the user says", () => {
    expect(ids("way")[0]).toBe("whey-liquid");
    expect(ids("wheat meat")).toEqual(["seitan-homemade"]);
    const gluten = ids("gluten");
    expect(gluten).toContain("seitan-homemade");
    expect(gluten).toContain("vital-wheat-gluten");
    // The name match ranks above the alias match.
    expect(gluten.indexOf("vital-wheat-gluten")).toBeLessThan(gluten.indexOf("seitan-homemade"));
  });

  it("finds the burrito tortilla as tortilla or burrito", () => {
    expect(ids("tortilla")[0]).toBe("tortilla-flour-vista-hermosa");
    expect(ids("burrito")).toContain("tortilla-flour-vista-hermosa");
  });

  it("finds the homemade whole wheat pancakes as pancake or pancakes", () => {
    expect(ids("pancake")[0]).toBe("pancakes-whole-wheat-homemade");
    expect(ids("pancakes")[0]).toBe("pancakes-whole-wheat-homemade");
    expect(ids("wheat")).toContain("pancakes-whole-wheat-homemade");
  });

  it("finds raw A2 milk as milk, a2 or raw, with whole milk's USDA values (2026-12-05)", () => {
    for (const q of ["milk", "a2", "A2", "raw"]) expect(ids(q), q).toContain("milk-a2-raw-whole");
    const a2 = TABLE.get("milk-a2-raw-whole")!;
    const whole = TABLE.get("milk-whole")!;
    expect(a2.per100g).toEqual(whole.per100g);
    expect(a2.source).toEqual(whole.source);
    expect([a2.group, a2.role, a2.units, a2.range]).toEqual([
      whole.group,
      whole.role,
      whole.units,
      whole.range,
    ]);
  });

  it("forgives one typo in a longer word, and any word order", () => {
    expect(ids("brocoli")).toEqual(["broccoli-boiled"]);
    expect(ids("chiken")).toContain("chicken-breast-roasted");
    expect(ids("rice brown")).toEqual(["brown-rice-cooked"]);
  });

  it("finds steamed asparagus as aspa or asparagus", () => {
    expect(ids("aspa")).toContain("asparagus-cooked");
    expect(ids("asparagus")).toContain("asparagus-cooked");
  });

  it("ranks exact and prefix matches before typo matches", () => {
    expect(ids("dates")[0]).toMatch(/^dates-/);
    expect(ids("salt")[0]).toBe("salt");
  });

  it("does not guess on short queries", () => {
    expect(names("egg").every((n) => /egg/i.test(n))).toBe(true);
    expect(ids("wey")).toEqual([]);
    expect(filterSections(groups, "zzz")).toEqual([]);
  });

  it("hides groups with no match", () => {
    expect(filterSections(groups, "olive").map((g) => g.group)).toEqual(["fat"]);
  });

  it("keeps everything as it is for an empty or blank query", () => {
    expect(filterSections(groups, "  ")).toEqual(groups);
  });
});

describe("steamed asparagus", () => {
  it("is the USDA food per 100 g", () => {
    // FNDDS fn:75202011 "Asparagus, fresh, cooked, no added fat".
    expect(TABLE.get("asparagus-cooked")?.per100g).toEqual({
      kcal: 21,
      protein: 2.36,
      carbs: 4.16,
      fat: 0.13,
      fiber: 2.3,
    });
  });
});
