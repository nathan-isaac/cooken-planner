import { describe, expect, it } from "vite-plus/test";
import { filterSections, groupByMacro, INGREDIENTS } from "./index.ts";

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
  const names = (q: string) =>
    filterSections(groups, q).flatMap((g) => g.ingredients.map((i) => i.name));

  it("matches anywhere in the name, ignoring case", () => {
    expect(names("rice")).toContain("Brown rice (jasmine), cooked");
    expect(names("RICE")).toEqual(names("rice"));
    expect(names("rice").every((n) => n.toLowerCase().includes("rice"))).toBe(true);
  });

  it("hides groups with no match and keeps the group order", () => {
    const result = filterSections(groups, "olive");
    expect(result.map((g) => g.group)).toEqual(["fat"]);
    expect(filterSections(groups, "zzz")).toEqual([]);
  });

  it("keeps everything for an empty or blank query", () => {
    expect(filterSections(groups, "  ")).toEqual(groups);
  });
});
