import type { Nutrients } from "./nutrition.ts";

/** One food of usda.generated.json, as scripts/usda-catalog.ts writes it from Statitrak's catalog. */
export interface CatalogFood {
  /** USDA's name for the food. */
  name: string;
  dataType: "foundation" | "sr_legacy" | "fndds";
  fdcId: number;
  /** Fiber is null where neither the food nor its fallback has a value. */
  per100g: Omit<Nutrients, "fiber"> & { fiber: number | null };
  /** The catalog food the fiber was taken from, when not this one. */
  fiberFrom?: string;
}

/** usda.generated.json: the catalog it came from and its foods by catalog id. */
export interface GeneratedCatalog {
  note: string;
  catalog: { file: string; version: string; sha256: string };
  foods: Record<string, CatalogFood>;
}
