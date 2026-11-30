import type { Ingredient } from "./nutrition.ts";

/** Lowercase words without accents or apostrophes: "McKay's Jalapeño" -> ["mckays", "jalapeno"]. */
function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .replace(/['’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** True when a and b differ by at most one insert, delete, substitution or swap of neighbours. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (x: string, from: number) => x.slice(from);
  return (
    rest(a, i + 1) === rest(b, i + 1) || // substitution
    rest(a, i + 1) === rest(b, i) || // a has an extra letter
    rest(a, i) === rest(b, i + 1) || // b has an extra letter
    (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2)) // swap
  );
}

/**
 * Typos are only forgiven in words this long, and never in the first letter,
 * so short queries never match by accident ("rice" is not "dice").
 */
const FUZZY_MIN = 5;

/** How well one query word matches one word of the text: lower is better, undefined is no match. */
function wordScore(q: string, word: string): number | undefined {
  if (word === q) return 0;
  if (word.startsWith(q)) return 1;
  if (word.includes(q)) return 2;
  if (q.length < FUZZY_MIN || q[0] !== word[0]) return undefined;
  if (withinOneEdit(q, word)) return 3;
  // A typo in a word still being typed: "brocol" for "broccoli".
  for (const n of [q.length - 1, q.length, q.length + 1])
    if (n >= FUZZY_MIN && n < word.length && withinOneEdit(q, word.slice(0, n))) return 4;
  return undefined;
}

/** A match through an alias ranks just below the same match on the name. */
const ALIAS = 0.5;

/**
 * How well an ingredient matches a search, lower is better; undefined when it
 * does not. Every word of the query must match a word of the name or of an
 * alias, in any order, exactly, as a prefix, inside the word, or (in longer
 * words) with one typo. A name that starts with the whole query ranks first.
 */
export function matchScore(ingredient: Ingredient, query: string): number | undefined {
  const qs = words(query);
  if (!qs.length) return undefined;
  const name = words(ingredient.name);
  const aliases = (ingredient.aliases ?? []).flatMap(words);
  let total = 0;
  for (const q of qs) {
    let best: number | undefined;
    for (const [list, extra] of [
      [name, 0],
      [aliases, ALIAS],
    ] as const)
      for (const w of list) {
        const s = wordScore(q, w);
        if (s !== undefined && (best === undefined || s + extra < best)) best = s + extra;
      }
    if (best === undefined) return undefined;
    total += best;
  }
  return name.join(" ").startsWith(qs.join(" ")) ? total - 1 : total;
}
