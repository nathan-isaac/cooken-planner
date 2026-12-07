import { describe, expect, it } from "vite-plus/test";
import type { Check } from "@cooken/plan";
import { misses } from "./format.ts";

const check = (id: Check["id"], pass: boolean, label: string = id): Check => ({
  id,
  label,
  pass,
  detail: "",
});

describe("what a shared day misses, in words (2026-12-06)", () => {
  it("lists what it misses, then says a meal is not realistic", () => {
    expect(
      misses([
        check("kcal", false, "1750-1800 kcal"),
        check("macros", false),
        check("walnuts", true),
        check("realistic", false),
      ]),
    ).toBe("it misses: 1750-1800 kcal and the 30/30/40 split, and a meal is not realistic");
    expect(
      misses([
        check("kcal", false, "1750-1800 kcal"),
        check("macros", false),
        check("fiber-veg", false),
      ]),
    ).toBe("it misses: 1750-1800 kcal, the 30/30/40 split and 40 g fiber or 1 lb vegetables");
  });

  it("reads right for one miss, only realism, or nothing", () => {
    expect(misses([check("macros", false)])).toBe("it misses: the 30/30/40 split");
    expect(misses([check("kcal", true), check("realistic", false)])).toBe(
      "a meal is not realistic",
    );
    expect(misses([check("kcal", true), check("realistic", true)])).toBeNull();
  });
});
