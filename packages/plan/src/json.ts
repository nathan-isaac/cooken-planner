/** A plain JSON object (not an array or null), when reading untrusted JSON. */
export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
