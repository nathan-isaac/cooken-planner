# Notes

Key notes from the user, newest last. Read this first; keep work focused on it.

## Current goal (2026-11-28, pivot)

> "We want to change it so that we just focus on one day at a time. It doesn't have to be
> specifically Tuesday, whatever. We just want to be able to swap out different meals and have it
> generate the rest of the plan for the day."

- A single-day planner, no weekday: one day = breakfast + lunch.
- Pick or swap a meal (from the meal list) for either slot; the app generates the rest of the day:
  adjusts the chosen meal's grams and fills / fits the other meal to hit the daily targets.
- Locking a meal keeps it fixed while the other one is regenerated.
- Show per-meal and day totals vs targets clearly.
- Daily targets: 1750-1770 kcal (1770 the limit since 2026-12-22, was 1800), 30/30/40
  protein/carbs/fat, fiber >= 40 g or 1 lb vegetables, 1/4 cup walnuts, no snacks, everything in
  grams.
- Out of scope for now: weekday rules (Wed shake, eggs M/T/Th/F, chicken / fish once on W/Th/F) and
  "all breakfasts / lunches equal". They stay in the raw data as background.

## Original goal (2026-11-28)

For now: a specific app to plan the user's meals from this data
([raw/2026-11-28-meal-plan.md](raw/2026-11-28-meal-plan.md)).

## Criteria (summary of the raw data; the raw file wins on any conflict; see the current goal for scope)

- Everything is measured in grams.
- 2 meals a day, Mon-Sun: breakfast and lunch. No snacks.
- Daily: 1750-1770 kcal (limit 1770 since 2026-12-22,
  [raw/2026-12-22-kcal-limit.md](raw/2026-12-22-kcal-limit.md)); macros 30% protein / 30% carbs /
  40% fat; 1 lb (454 g) vegetables or at least 40 g fiber; 1/4 cup walnuts (~29 g).
- Wednesday breakfast is a protein shake.
- Eggs at least on Mon, Tue, Thu, Fri; at most 3 eggs per meal.
- Chicken once per week, on Wed, Thu or Fri.
- Fish (salmon, halibut or sardines) once per week, on Wed, Thu or Fri.
- All breakfasts: same kcal and same macro ratio. All lunches: same kcal and same macro ratio.
- Lunch is usually beans and a grain, both bulk batched for the week.
- Meals come from the user's breakfast and lunch lists, adjusted to fit the criteria.
- Ingredients come from the user's organic ingredient list (not all have to be used).

## UI notes

- 2026-11-28, "+ Add an ingredient" list: "group by macro". Groups are computed from the nutrition
  table, never hand-tagged: Protein, Carbs, Fat by which macro gives the most of the ingredient's kcal
  per 100 g (4/4/9 kcal per g), then "Seasonings (near-zero kcal)" for anything whose teaspoon (or
  tablespoon, when it has no teaspoon) is under 10 kcal: spices, baking powder, salt, fresh herbs,
  citrus juice, vinegar, soy sauce. Alphabetical within each group. By this rule whole eggs, salmon,
  sardines, tofu and cheese land under Fat. The user is deciding between this calorie rule and grams.
- 2026-11-28, "+ Add an ingredient" is a searchable combobox (hand-rolled ARIA combobox + grouped
  listbox): typing filters anywhere in the name, ignoring case; empty groups hide; arrows move, Enter
  adds, Esc closes; focus stays in the box so several ingredients can be added in a row.
- 2026-11-29, the user searched "way" for whey and found nothing: picker search is forgiving.
  Ingredients have aliases (whey <- "way"; seitan <- "gluten", "wheat meat"; gluten flour <- "vital
  wheat gluten"; garbanzo, coriander, protein powder, ...). Every query word must match a word of the
  name or an alias, in any order: exact, prefix, inside a word, or with one typo in words of 5+
  letters (never the first letter). Best matches first: the name starting with the query, then
  exact, prefix, inside-word, typo; an alias match ranks just below the same name match. Sections
  are ordered by their best match. An empty query keeps the grouping as is.

- 2026-11-28, "give me an option to swap out an ingredient": each row has a swap button (⇄, tooltip
  "Swap") that opens the searchable picker under that row. Suggested first: the row's macro group,
  same kind of food first (other grains for quinoa), then the amount closest to the row's; then the
  full grouped list. Each option shows the matched amount and the kcal change ("→ 47 g · −9 kcal").
  - Matched amount keeps the row's main macro (same carbs for a carb row). Seasonings keep their grams.
    When that macro is only a trace in the new ingredient (under 25% of its kcal), kcal are matched.
  - The new ingredient takes the row's place. The day is re-fitted only when that meal is unlocked and
    the day was auto-fitted before (no hand edits since); otherwise only the row changes.
  - Undo (button, Ctrl/Cmd+Z outside inputs, or the Undo in the swap notice) steps back through every
    plan change.

## Ingredients

- 2026-11-29, "for the cooken planner add way from raw milk as a ingredient (could use it for many
  things one being a shake or making bread etc." ("way" = whey). Added "Whey, liquid (from raw
  milk)": the liquid left after souring or culturing raw milk, not whey protein powder. Values: USDA
  SR Legacy "Whey, acid, fluid" (FDC 170885) per 100 g: 24 kcal, 0.76 g protein, 5.12 g carbs,
  0.09 g fat, 0 fiber; 1 cup = 246 g. Acid whey because whey from raw milk at home usually comes
  from clabber, straining yogurt or kefir, or ricotta/paneer. Rennet cheese gives sweet whey (FDC
  171282: 27 kcal, 0.85 P, 5.14 C, 0.36 F), close enough that one entry covers both. Grouped under
  Carbs (lactose gives most of its kcal). Usable anywhere an ingredient is (shake, liquid in bread),
  in grams like everything else.

- 2026-11-29, the user's homemade gluten (seitan) recipe, verbatim in
  [docs/raw/2026-11-29-seitan-recipe.md](raw/2026-11-29-seitan-recipe.md), is the source of truth for
  seitan. Brands (user): "Use McKay's and Organic gluten flour from Azure Standard." Seitan's per-100 g
  values are computed from the recipe (`packages/plan/data/recipes.json`): dough plus the broth it
  soaks up, over the cooked batch weight. Math, sources and the old-vs-new comparison:
  [docs/recipes/seitan.md](recipes/seitan.md).
- 2026-11-30, the user weighed a cooked seitan batch (user): "The moisture is evaporating, it was 2 kg
  plus 152 g. I'd assume around 2 kg + 150 g for the whole batch of glutens." Scale read 2148 g. The
  cooked weight is now 2150 g, weighed (was a 1500 g estimate, no more "est."); it loses a little
  moisture as it cools. Per 100 g: 93 kcal, 16.7 g protein (was 130 kcal, 23.7 g).
- 2026-12-01, broccoli is steamed, not boiled (user). The catalog has no steamed broccoli; the user
  picked FNDDS fn:72201211 "Broccoli, fresh, cooked, no added fat", labelled "Broccoli, steamed" (id
  `broccoli-boiled` kept so saved days resolve). Per 100 g: 41 kcal, 2.67 g protein, 6.51 g carbs,
  0.35 g fat, 2.5 g fiber (boiled sr:11091 was 35 / 2.38 / 7.18 / 0.41 / 3.3).
- 2026-12-03, asparagus added (task: searching "aspa" found nothing). FNDDS fn:75202011
  "Asparagus, fresh, cooked, no added fat" (fdcId 2709834), labelled "Asparagus, steamed" (id
  `asparagus-cooked`) to read next to "Broccoli, steamed". Per 100 g: 21 kcal, 2.36 g protein,
  4.16 g carbs, 0.13 g fat, 2.3 g fiber. Vegetable role, no per-food range or household units,
  same as broccoli. Not in any meal template yet. The catalog marks this FNDDS row
  low_confidence=1 (broccoli's is 0); `pnpm usda` ignores the flag.
- 2026-11-29, so carb-heavy breakfasts still fit around a locked lunch with the new seitan, the
  scrambled-eggs template's apple went from 200 g to 300 g.
- 2026-11-29, after the switch to Statitrak's catalog values, the pinto-beans-rice template's
  zucchini went from 350 g to 400 g so it reaches 1 lb of vegetables with any breakfast (it fell
  1 g short of the fiber aim with whole-wheat pancakes).

- 2026-11-29, "for the macros calculations are you using the same source data as statitrak? I would
  like them to be the same source data if they are not." / "As in the USDA database copy etc."
  Every USDA number now comes from Statitrak's catalog file (catalog-2026.10-1.sqlite), by
  Statitrak's catalog id, read the way Statitrak reads it; `pnpm validate` checks it. Where
  Statitrak would pick another entry for the same food, Cooken switched (33 foods). Rule, fiber
  handling and the old-vs-new table: [docs/usda-catalog.md](usda-catalog.md).

- 2026-11-29, "I would like to have some way to see the macro breakdown per ingredient ... If
  something is a little off, which ingredient would be the best to change or remove or add."
  - Each meal's table shows protein, carbs and fat (and fiber on wide cards) in grams per row, with a
    total row. Each number is tinted by the row's share of the meal's total of that macro, so the
    rows that drive a macro stand out; hover for the exact grams and share. Narrow cards show
    "P · C · F" under each name instead.
  - "What to change" appears when the day's kcal or macro split is off: the gap (kcal to the range;
    grams of each macro to its share at the day's kcal) and up to 6 single changes (adjust grams,
    remove, add a food the user eats at that meal per their templates, swap at the matched amount),
    each with the resulting kcal and split and Apply (undoable). Ranking: changes that reach the
    targets first, smallest first (kcal moved; adding or swapping counts a little extra), then the
    ones that come closest; at most 3 per kind. Locked meals, eggs, walnuts, fixed amounts and
    seasonings are left alone, vegetables stay at or above their recipe amount, recipe parts
    (gluten flour, broth powder, water) are never suggested, and no change may break a daily check
    that passes now.
- 2026-11-29, whey at 3 g in the user's shake is the fitter's doing: a row swapped in (or added) has
  no template amount, so each re-fit may take it to 40% of its current grams (soy milk 335 g ->
  whey 215 g, then 86, 56, 44, 37, 32 g over five re-fits). Not sensible for a shake's liquid.
  Fixed 2026-11-30 (see Realistic meals).
- 2026-12-01, new ingredient (user): Vista Hermosa organic flour tortillas, big burrito size, 10 in,
  made with avocado oil. Values from the package label (photo 2026-12-01), per 1 tortilla (81 g):
  270 kcal, 13 g protein, 34 g carbs, 10 g fat, 2 g fiber, 550 mg sodium; 6 per 17 oz (486 g)
  package. Stored per 100 g (333.3 kcal, 16.05 g protein, 41.98 g carbs, 12.35 g fat, 2.47 g
  fiber), household unit 1 tortilla = 81 g. Found as "tortilla" or "burrito". Not in any meal
  template unless the user asks.
- 2026-12-01, tortillas come whole (user): "I'd want to have an option to have multiple tortillas if
  I wanted to." A tortilla row holds 1-4 whole tortillas (81-324 g), set with a stepper in the meal
  table; never a part of one. Foods marked `"whole": "<unit>"` work this way: the planner keeps the
  user's count (like eggs) and fits the other rows around it; a pasted AI meal rounds to whole
  tortillas (over 4 is an error); a row swapped to tortillas takes the whole count nearest its
  carbs; household amounts show whole tortillas only.
- 2026-12-03, eggs counted like tortillas (user): "Egg, whole (large)" (1 egg = 50 g) is picked as
  a whole number of eggs with the tortilla stepper, grams still shown, and the planner keeps the
  user's count (never rescales, snaps or drops it). One mechanism: eggs got the same per-food
  whole count (`whole` + `range` in data/ingredients.json) as tortillas; the egg-only code paths
  went. The user said "say 1-6"; the stepper stops at 3 (150 g) because of the standing rule of
  at most 3 eggs a meal (open question: raise both to 6?). A pasted egg row rounds to whole eggs,
  over 3 is an error.
- 2026-12-05, new ingredient (user): "Raw A2 milk (whole)". An equivalence, not its own values: A2
  differs only in the beta-casein type and raw vs pasteurized barely changes macros, so it uses
  the same USDA row as "Whole milk 3.25%" (fd:1077), the same liquid role and 1 cup = 244 g.
  Found as "milk", "a2" or "raw". The user may send a farm label later to replace the values.
- 2026-12-05, protein powder (user): the pancake breakfast came out as 70 g pancakes, 116 g dry
  pea protein and 31 g yogurt, and "Realistic meals: ok" passed. Rule now: protein powder is never
  a bare row. It is mixed into a shake (at least 240 g liquid and 5 g liquid per gram of powder)
  or into yogurt (4 g yogurt per gram), and a meal holds at most 2 scoops (user: "for shakes and
  for yogurt alike"; 2 x the label's 35 g serving = 70 g). Data: data/realism.json `powder`; the
  ratios to liquid and yogurt join the rice rule as hard limits of the fit, snap, fix and swap;
  the gate adds "powder" (over 2 scoops) and "carrier" (no yogurt and under 240 g liquid). A meal
  with both a liquid and yogurt keeps both ratios. Yogurt got a range of 100-750 g a row.
- 2026-12-05, the pancake breakfast (user): "The goal is to have at least one pancake. We could add
  some tofu to breakfast if that helps." Pancakes at least 120 g (one pancake is about 60-75 g: the
  725 g batch makes 10-12 at 1/3 cup batter; USDA's 6 in pancake is 77 g), the powder as a shake on
  the side (soy milk 300 g, 240-500) and firm tofu (100 g, 50-250); swapping the soy milk for yogurt
  stirs the powder into it. The day the user reported, balanced: pancakes 120 g, powder 57 g in
  228 g yogurt, 985 kcal, protein 58 g; the day 1774 kcal, protein 135 g (30%), on target.
- 2026-12-05, what the powder rule costs (sweeps): realistic pairs 231 of 231 (unchanged); on target
  230 of 231 (pancakes + garbanzos misses 29% protein: the breakfast at its kcal cap, the plate at
  its 1000 g cap; before, it took 104 g of powder); snapped 227 (was 230); breakfast twice on
  target 203 (was 222: two pancake breakfasts leave too little of the day for protein, 20 of 21
  miss it); lunch twice snapped 198 (was 205); overnight oats around the locked lunch now 29%
  protein, the pancake breakfast there 28%.
- 2026-12-05, the user accepted those misses ("yes accept and fix the gap"): pancakes + garbanzos at
  29% protein, breakfast twice on target 203 (was 222), snapped 227 (was 230), lunch twice snapped
  198 (was 205). The gap fixed: a template row the powder was swapped into (the tofu row, 50-250 g)
  kept its own bounds, and with haystacks the re-fit took 74 g; every powder row is now capped at
  2 scoops (rowSpec), and a meal's powder rows together are one hard limit of at most 2 scoops
  (a limit like the rice rule: the fit, snap, fix and swap keep it). Sweeps
  after: unchanged (231 realistic, 230 on target, 227 snapped, 203 and 198). The powder's ratios
  now sit in data/realism.json `ratios` with the rice rule (no `min`: only a most).
- 2026-12-06, steamed broccoli (user bug): the pinto lunch said "Broccoli, steamed 200 g, not
  400-1200 g". User: "This is wrong. The max should be around 200 grams." Cause: a food swapped
  into a template row took that row's bounds (zucchini, 400-1200 g: a vegetable row keeps at least
  its recipe grams), and broccoli had no range of its own; several lunches also shipped broccoli at
  250 g, up to 750 g. Now steamed broccoli and asparagus are 50-200 g a row (150 typical), a row's
  template bounds are kept within its food's own range (the food's range when they do not meet),
  and every broccoli row is at most 200 g. The lunch at 39% of the day came from the hand edit the
  bounds forced (a hand edit stops the re-fit); a swap now re-fits to a realistic lunch. To keep
  40 g fiber without stretching broccoli, the pancake breakfast got chia seeds (15 g, 6-45).
  Sweeps: realistic 231 (unchanged), on target 230 (unchanged), snapped 226 (was 227), breakfast
  twice 203 (unchanged), lunch twice snapped 201 (was 198). Around the locked scrambled eggs,
  black beans, seitan steaks, salmon and chicken breast (broccoli their only vegetable) now miss
  40 g fiber / a pound of vegetables by 2-4 g, and the pancake breakfast there is at 27% protein.
- 2026-12-06, a second vegetable (user: "add a vegetable to those lunches"): the four lunches
  broccoli was the only vegetable of, which missed 40 g fiber / a pound of vegetables around the
  locked scrambled eggs, got one that suits the dish: black beans and rice zucchini (150 g,
  150-450, as in the pinto version), seitan steaks carrots (150 g, 130-450), salmon with garlic
  and dill asparagus (150 g, 150-200, within its range), chicken breast carrots (150 g, 130-450).
  Those four days now pass. Sweeps: realistic 231, on target 230, breakfast twice 203 (all
  unchanged); snapped 228 (was 226); lunch twice snapped 198 (was 201).
- 2026-12-06, the user accepted lunch twice snapped 198 (was 201) after the second vegetable.
- 2026-12-06, pancakes weighed (user): the whole cooked batch is 796 g, replacing the 725 g estimate
  (no longer "est."). Per 100 g: 170.7 kcal, P 4.5, C 24.7, F 6.1, fiber 3.2 (was 187.4, 5.0,
  27.1, 6.7, 3.5). One pancake is 796 / 10-12 = about 66-80 g, so the 120 g floor stays above one.
- 2026-12-06, eggs (user): "start with 3 but let the user select how many similar to the tortillas."
  Every egg meal starts with 3 (all five already did). The stepper picks 1-6 (egg range 50-300 g);
  the planner itself picks at most 3 a meal (the egg rule: a pasted AI meal over 3 is an error, a
  row swapped to eggs takes at most 3; Count.planned). The daily "At most 3 eggs per meal" check
  is gone: it could not tell the user's count from the planner's, and a count the user picks is
  kept, never flagged nor clamped. Sweeps after both: realistic 231, on target 231 (pancakes +
  garbanzos now meets, was 230), breakfast twice 203 (unchanged); snapped 227 (was 228), lunch
  twice snapped 197 (was 198), both from the lighter pancakes.
- 2026-12-06, the user accepted snapped 227 (was 228) and lunch twice snapped 197 (was 198) after
  the pancake batch was weighed.
- 2026-12-06, an ingredient locked (user): "Add the option to lock an ingredient, so that when you
  say balance, it doesn't adjust that ingredient amount. It needs to work for both desktop and
  mobile." Each row has a lock button (desktop: beside swap and remove; phone: before the name),
  "Lock <food> amount". A locked row keeps its grams through Balance, every re-fit, snapping,
  the suggestions (never adjusted, removed or swapped by one) and a paste into another meal; a
  locked walnut row counts toward the 1/4 cup, no second walnut row is added beside it, and the
  rest goes to another unlocked meal. The
  user may still type its grams (it stays locked); swap and remove are off until it is unlocked.
  A locked meal keeps everything as it is and shows which rows are locked; unlocking the meal
  leaves the row locks. If a lock makes the meal unrealistic or the day unreachable, the
  realism messages and checks say so; a locked row never moves. Locks are saved with the day
  (older saves: none locked). User: "The locking can be undone when you say new day": New day
  clears every ingredient lock (locked meals stay). With every meal locked New day is off, so
  row locks stay until a meal is unlocked.
- 2026-12-06, sharing by link (user: "make it so that you can store state in the URL, that way
  meals can be shared"): "Share day" and each meal's "Share" make a link with the plan after the
  # (nothing goes to a server, the static site needs no routes): `#v1.` and base64url of the
  deflated compact JSON (slots, meal ids, rows as food id + grams + lock, meal locks, copies, and
  any pasted meal; never names or nutrition). Deflate takes a day from 520 to 322 characters and
  a meal from 242 to 172, so links are about 350 and 200 characters with
  https://plan.cooken.dev/#. Opening a link shows a banner to load it or dismiss it; a meal
  loads into the slot picked; loading is undoable and takes the link out of the address. The
  link is read strictly: unknown foods or meals, bad grams or a damaged, newer or too long link
  are left out and named (never a crash), at most 3 meals of 30 rows; how the shared plan
  measures up (checks, realism) shows before loading. Copy link, or the phone's share sheet. A
  pasted meal in a link must match its id (a hash of its content), so the same pasted meal loaded
  back is one meal, never a duplicate. The banner says what a shared day misses ("As shared, it
  misses: 1750-1800 kcal and the 30/30/40 split, and a meal is not realistic. Balance can fix
  most of it."); a notice goes when a dialog opens, so it never sits over it.
- 2026-12-05, swap suggestions leave out a food the row's bounds would cut short of the row's
  macro (found when adding A2 milk shifted a seeded swap test): in a re-fitted shake, halibut,
  chicken or seitan for the pea protein stopped at the row's 105 g cap, under half its protein,
  and the re-fitted day could then not be both on target and realistic. Such foods can still be
  picked from the full list.
- 2026-12-05, new homemade recipe (user): whole wheat pancakes, one batch 2 cups whole wheat flour,
  2 tbsp sugar, 2 tsp baking powder, 1 tsp salt, 3 tbsp oil, 2 1/4 cups water. "Grams per pancake
  vary", so they are logged in grams of the finished product (the user cuts a pancake to match).
  Same process as seitan: batter by USDA household weights (240 g flour, 23.5 g sugar, 9.2 g baking
  powder, 6.1 g salt, 42 g avocado oil, 533 g water = 853.8 g) over the cooked batch. **Estimate,
  not weighed: 725 g cooked** (about 15% cooked off), one number at `cooked.grams` in
  data/recipes.json; marked "est." until weighed. 187.4 kcal, P 5.0, C 27.1, F 6.7, fiber 3.5 per
  100 g. "Whole wheat pancakes (homemade)", grain, 50-400 g a row (150 typical), found as
  "pancake". Math: docs/recipes/pancakes.md.
- 2026-12-05, the pancake breakfast uses the pancakes (user): the whole-wheat-pancakes template's
  batter rows (flour 50 g, sugar 2, baking powder 2, avocado oil 2) became one row of the homemade
  pancakes, 150 g (60-400; 50 g flour is about 150 g cooked), the toppings and sides as they were.
  Sweep after: realistic 231 of 231 (was 231), on target 231 (231), snapped 230 (229); the fitted
  pancake breakfast takes 117 g of pancakes (it was 27 g of flour, about 80 g of pancakes).
  The meal's note keeps the user's list as written (1/2 tsp salt); the recipe uses 1 tsp, from the
  2026-12-05 message (docs/raw/2026-12-05-pancake-recipe.md). A day saved before a meal's template
  rows changed reads back with its rows tied to the template by food (a food the template no
  longer has is tied to none), instead of failing to open. Saves now keep each meal's template
  rows (its foods in order) to tell a changed template from a swapped row; saves without them
  are judged by their rows.

## Realistic meals (2026-11-30)

The user approved the staged hybrid ("yes to all, start building"; spec: the realistic-plans
consensus page and round-2 research). Decisions, all yes:

1. Staged, in this order: (1) stop the ratchet, (2) roles with absolute gram ranges, meal caps,
   role-aware swaps and a pure plausible(meal) gate on every path (never widen bounds silently;
   if no realistic answer exists, say so), (3) smarter balance in the existing fit (a free scale
   per meal, a kcal band and protein floor per meal, slack to per-meal scale first, then the flex
   rows of the flexible meal, never liquid, vegetables or flavour), (4) the same meal twice,
   (5) household portions by floor/ceiling snapping with one closing row, (6) per-meal copy/paste AI.
2. An optional third meal or snack slot: a day becomes a list of meals.
3. Same meal twice: linked by default (one set of amounts counted twice), "unlink" makes a free
   copy; the walnuts' daily total splits across copies; old saves migrate.
4. Starting caps (data, easy to tune): shake <= 700 g with >= 240 g liquid and >= 50% liquid by
   weight; plate <= 900 g; each meal 40-60% of the day's kcal (with 3 slots, a smaller snack band);
   > = 25 g protein per meal (a snack exempt or lower).
5. Copy/paste AI last, strictly validated, the planner recomputes every number.

Built so far (stages 1-3):

- The ratchet is gone: meal rows remember the template row they fill (`templateRow`), so a
  swapped-in ingredient keeps that row's role and bounds by position; an added row takes its
  role's bounds. A re-fit no longer depends on current grams, so re-fitting twice changes nothing
  and the shake's liquid never drops under 240 g (property test over random swaps, adds, 10
  re-fits). Old saves get their template rows by ingredient.
- Roles: liquid, broth, protein, legume, grain (incl. potatoes, noodles, flour), veg, fruit, seed
  (nuts and seeds), fat (oils, butter, cheese, avocado, olives), flavour. An ingredient's usual role
  comes from its food group (seasonings: flavour) unless it names one (soy milk, milk and whey:
  liquid). The shake template is soy milk 300 g, protein powder 35, flax 15, chia 10, walnuts 29,
  blueberries 80, banana 60 and cinnamon 1.
- Swaps stay in the row's role: a liquid for a liquid at the same grams (likewise vegetables and
  seasonings), else the same main macro; amounts stay within the row's bounds, never 0 g, and a
  suggestion never breaks a realism rule the meal passes. Recipe-only parts (gluten flour, broth
  powder, water) are never suggested.
- The realism gate is the daily check "Realistic meals"; each meal card lists what is off. The
  generator ranks realistic days first; What to change only offers changes that leave the changed
  meal realistic.
- Eight lunches were over the 900 g plate cap at their own recipe and were trimmed to <= 900 g
  (undone 2026-12-01: all eight are back at these original grams; see Round 2 below):
  pinto beans and rice (rice 130 -> 90, seitan 170 -> 140; zucchini stays 400 for the
  pancakes day), garbanzos (carrot 150 -> 130), haystacks (rice 120 -> 90, lettuce 100 -> 80,
  olives 30 -> 25, salsa 60 -> 50), big salad (lettuce 200 -> 150, cucumber 150 -> 130), pizza
  squash (squash 300 -> 220, mushrooms 80 -> 70), stir fry (cabbage 100 -> 50), noodle soup (broth
  500 -> 300, carrot 100 -> 90, broccoli 150 -> 100), tomato soup (tomatoes 400 -> 350, broth
  200 -> 150).
- Sweep of all 231 breakfast x lunch pairs: on target (kcal range, +/-2 pts) 231 before and after
  the new balance; every daily check 231 / 231; realistic 57 before, 226 after (5 lunches and 1
  breakfast stay a little over their size cap; the realism check says so).

Built in stages 4-5 (2026-11-30):

- A day is a list of meals: breakfast, lunch and an optional third meal ("+ Add a third meal"
  fits the best meal from either list; Remove takes it out). The raw meal list says "no
  snacks", so there is no snack kind or snack template: the third meal may be any meal from
  the list, or the same as another.
- The same meal twice: any slot can be "Same as <meal>". A linked copy is that meal (one set
  of amounts, counted once per copy); its edits and its lock go to the meal it copies. Unlink
  makes a free copy with the same grams and lock. Taking out a meal hands its grams to its
  first copy.
- The day's 29 g of walnuts split evenly over every copy of an unlocked meal that carries them
  (a breakfast eaten twice: 14.5 g each, linked or unlinked); walnuts in a locked meal count
  first. What to change counts every copy.
- Saves: the planner now writes `cooken-planner:day:v2` (the day as a list, plus meals made up
  for the day, for the paste step) and reads the old v1 save once (breakfast, lunch and locks);
  the v1 key is left as it was. Since 2026-12-01 the v1 save is read only when there is no v2
  save at all (see round 3).
- Household portions: after every planner action the fitted grams snap to the portion step
  below or above (1/4 cup, 1/2 serving, whole eggs and cloves, tsp, 1/2 tbsp, else 10 g;
  `data/portions.json`), with one flex row (grain, legume, fat or protein, of the plate first)
  left in grams to close the gap. The closest mix that keeps every daily check the fitted day
  passes wins; if none does, the grams stay as fitted and the day says "Amounts not rounded
  to household portions". Meal cards show the household amount next to the grams ("1 1/4
  cups", "3 eggs"). Locked meals, eggs, walnuts and seasonings keep their grams.
- Sweep of all 231 breakfast x lunch pairs after stages 4-5: on target 231, every daily check
  231, realistic 226 (unchanged). Household portions: 224 of 231 snap. With breakfast eaten
  twice as a third meal: 225 of 231 on target, 157 snap (each step counts twice; two shakes
  never do); with lunch eaten twice: 182 on target. Walnuts total 29 g on every one.

Built in stage 6 (2026-11-30), per-meal copy/paste AI:

- Each meal card has "Ask an AI": Copy prompt copies a self-contained prompt for that meal
  (its kcal band and protein floor, what it should bring given the rest of the day, the day's
  rules, each role's gram range and the meal size caps, every food it may use with per-100 g
  values, roles and household units, the user's usual meals for the slot, a hash of the day and
  slot, and "Answer with JSON only" with the exact schema `{v: 1, dayHash, name, items:
  [{ingredient, role, grams}]}`). The user has no dislikes (2026-12-01), so the prompt has none.
- Paste answer reads the reply strictly (a code fence or words around the JSON are tolerated):
  version 1, the hash of the day as it is now (any change since copying makes it stale), a name
  of 1-80 characters, 1-20 items, known foods only (never recipe-only parts), a role the food
  has (its usual one or one the meal list gives it), grams a number over 0 and up to the
  largest meal cap (1200 g since 2026-12-01),
  seasonings at most 60 g, at most 3 eggs, each food once. Every problem is listed.
- The AI's grams only shape the meal: each row's bounds come from its food's own range or else
  its role's (data/ingredients.json, data/realism.json), seasonings keep their grams, eggs round
  to whole eggs, walnuts are placed by the planner. The meal is a shake when liquid is at least
  half its grams, a soup when broth is at least 20% (2026-12-01), else a plate. The
  planner balances and snaps the day, and the pasted meal must pass the realism gate.
- A preview shows the meal before and after, the day's kcal, split and checks, and the rows of
  other meals the refit moved; Accept is one undoable change. The meal is stored in the day as
  a meal made up for it (`adhoc:<hash>`), listed under "Pasted for today", and survives reload;
  it leaves the day as soon as no slot eats it (2026-12-01; before, only on the next paste).
- Rules: pasting into a linked copy gives that slot a meal of its own (like picking a meal
  there); the meal it copied stays. Pasting into a meal with copies changes them too. A locked
  meal (or a copy of one) cannot be pasted into; its buttons say to unlock it.

Round 2 (2026-12-01), the user's answers to last round's questions ("one more round, then
approve"):

1. Soup, not trimming: "add a soup meal kind with a higher gram cap (liquid/broth allowed to
   dominate) instead of trimming lunches to 900 g"; restore the trimmed lunches, decide per dish
   for the non-soups.
2. "A batched or linked (same meal twice) lunch stays in exact grams: it is not snapped; other
   meals still snap."
3. Finer portion steps (e.g. 1/8 cup or 25 g for cooked grains), and oil in tbsp (1 tbsp,
   1/2 tbsp steps; no "5 tsp").
4. Ranges per kind of ingredient rather than one narrow range per role: avocado a sensible fat
   range (like 30-200 g), oils stay small, cheese moderate; for added and pasted rows.
5. No dislikes: the prompt has none.

What changed:

- Seitan weighed (main, 2026-11-30) makes it 93 kcal and 16.7 g protein per 100 g (was 130 and
  23.7), so the same protein weighs about 43% more and seitan lunches near 900 g went over the
  plate cap (realistic days 226 -> 209). The plate cap is now 1000 g (data/realism.json), about
  that extra seitan; fried eggs and hash browns starts at 120 g cottage cheese (was 100) so it
  still balances around a locked haystacks lunch.
- A soup kind: at most 1200 g, broth may dominate, the same protein floor and kcal band as a
  plate. Noodle soup (1152 g) and tomato soup (984 g) are soups. The other six trimmed lunches
  (pinto beans and rice 970 g, garbanzos 912, haystacks 965, big salad 963, pizza squash 981,
  stir fry 947) fit the 1000 g plate cap as they were, so all eight are back at their original
  grams. Each restored row keeps the lower bound it had while trimmed, so the fit can still use
  the smaller amounts on tight days. Kinds are data: the paste prompt lists every kind and how a
  pasted meal is known as one, and saves accept any kind in realism.json.
- A lunch eaten twice (linked, or free copies of the same lunch) is one batch: it keeps the
  fitted grams to the gram, and the rest of the day still snaps (portions.json "batched").
- Portions: cups step by 1/8 (25 g of cooked rice), oils by 1/2 tbsp (tbsp comes before tsp),
  meal cards show eighths ("1⅜ cups").
- Ranges by food: an ingredient may carry its own range (data/ingredients.json), which wins over
  its role's for rows that are not a template's own (added, pasted, swapped into another job):
  avocado 30-200 g, cheddar 10-100 g, mozzarella 10-120 g, olives 10-80 g. Oils and butter keep
  the fat role's 3-30 g. The prompt lists each food's own range.
- Paste fix: Accept could put back a change Undo had just taken out (Cmd/Ctrl+Z under the
  dialog); now the preview only holds for the day it was checked against, and the shortcut
  leaves the day alone while the dialog is open.
- Sweep of all 231 breakfast x lunch pairs, round 1 -> round 2: on target 231 -> 231; every
  daily check 231 -> 231; realistic 226 -> 229. Household portions snap 224 -> 229; with
  breakfast eaten twice 157 -> 177; with lunch eaten twice 117 -> 198 (the lunch kept in grams,
  the breakfast snapping). Lunch eaten twice on target 182 -> 181.

Round 3 (2026-12-01), the user's answers to round 2's questions (a last short round before
approval):

1. Plate cap: keep it at 1000 g. The user's decision; no change.
2. Overnight oats: more oats and less soy milk, so it fits to a normal bowl.
3. Noodle soup: at least 60 g noodles.
4. Yes: a meal card says when a lunch eaten twice stays in exact grams (one batch).

What changed:

- Overnight oats is 45 g oats (30-60 g) and 250 g soy milk (200-300 g), was 15 g (6-45) and
  500 g (200-1500). Fitted bowls are 410-570 g with 30-41 g oats (⅜-½ cup) and about 1⅛ cups
  of soy milk (were 800-1000 g with 10-30 g oats and 640-760 g soy milk). The oats floor is
  30 g, not 40: with 40 g, overnight oats no longer fits around a locked haystacks lunch (fat
  38%), as the oats' carbs leave no room. Noodle soup's noodles are 60-180 g (were 20-180), so it no longer fits to
  20 g noodles.
- "Exact grams: one batch" on the card of a lunch eaten twice (on the meal itself, and on each
  free copy; a linked copy shows "Same as lunch").
- Saves: a v2 save that no longer fits the data (a meal or food renamed, broken JSON) used to
  bring back the old v1 day and then write it over the v2 save. Now the planner starts a new day,
  keeps the unreadable save under `cooken-planner:day:unreadable:<time>` (never written over or
  deleted) and says so above the day until dismissed. The v1 save is read only while there is no
  v2 save.
- A pasted meal leaves the day as soon as no slot eats it (choosing another meal, linking the
  slot, taking the third meal out), not on the next paste.
- Review clean-ups: one rule for which lists a slot may take a meal from (the third meal: both);
  one place for the day's totals (each copy counted); slot names in one place; the closing row
  of the portion snap uses the same kcal per gram as the day's split; a restored pasted meal's
  rows must have min <= grams <= max and a fixed row no bounds.
- Sweep of all 231 breakfast x lunch pairs, round 2 -> round 3: on target 231 -> 231; every
  daily check 231 -> 231; realistic 229 -> 229; household portions snap 229 -> 229. Breakfast
  eaten twice: on target 225 -> 220, realistic 229 -> 227, snap 177 -> 172 (two bowls of the new
  oats in a day carry more carbs). Lunch eaten twice: on target 181 -> 168, realistic 212 -> 211,
  snap 198 -> 192 (the oats and the 60 g noodle floor).

Round 4 (2026-12-01), the user's rice rule, steamed broccoli and the round 3 follow-ups:

1. Rice rule (user): in any meal with both rice and beans (black, pinto, garbanzo or other
   legumes), cooked rice is between 1/4 and 1/3 of the cooked beans by weight. Never 1:1.
2. Broccoli is steamed (see Ingredients): FNDDS fn:72201211, id `broccoli-boiled` kept.
3. Round 3 follow-ups, the recommended answers (user agreed): keep the oats floor at 30 g (no
   change); an unreadable save opens a fresh generated day (no change); template rows also
   respect each food's own range (avocado 30-200 g etc.).

What changed:

- The rice rule is data (data/realism.json `ratios`: rice, by its `rice` tag on brown and white
  rice, to beans, any legume, 0.25-1/3). It holds for every meal: templates, swapped, added and
  pasted rows, beans as a side. The realism gate says so per meal ("rice 130 g is 72% of the
  beans 180 g, not 25-33%"); the paste prompt states the rule.
- The fit holds it hard, never as a soft pull: it starts inside the band (rice moved in first,
  then beans), each step on rice or beans stays inside given the other rows, a joint step scales
  rice and beans together so the fit can still move along the band's edge, and whole grams are
  rounded back into it. Portion snapping picks rice after its beans, a step within the band they
  leave or else the nearest whole gram in it, and never keeps a mix that breaks it. A swapped-in
  row lands within the band where its bounds allow; What to change only offers changes that keep
  the meal realistic, so the rule too.
- Templates start at about 0.3; the rice's calories went back into beans (chicken thighs: into
  beans and 4 g more olive oil), so kcal stay within 5 of what they were, carbs drop 0-2 points
  (chicken thighs 4) and protein rises 0-2 points. Rice / beans grams, before -> after: black
  beans and rice 130/180 -> 70/235; pinto beans and rice 130/180 -> 70/230; garbanzos and rice 80/160 -> 55/180; seitan steaks
  with rice 150/100 -> 57/190; haystacks 120/150 -> 60/200; salmon with garlic dill 120/150 ->
  60/205; chili (seitan and chicken) 100/150 -> 57/190; baked chicken breast 120/150 -> 60/205;
  chicken thighs 120/150 -> 54/180 (olive oil 8 -> 12); cabbage salad 50/150 lentils -> 47/155.
  Beans keep their lower bound and go up to 3x; rice may go from 1/4 of the fewest beans to 1/3
  of the most, so the band is reachable over the beans' whole range (a data test checks it).
- Template rows stay within their food's own range (a data test fails on any row outside it):
  haystacks avocado 60-200 g (was 60-450) and olives 10-80 (10-90), chili with seitan avocado
  30-150 (20-150), big salad olives 12-80 (12-90), pizza squash olives 10-60 (8-60), kalamata
  16-80 (16-120) and mozzarella 20-120 (20-180), baked potato chili cheddar 10-60 (8-60), seitan
  sushi avocado 60-200 (60-480), the veggie omelet's mozzarella 10-20 (6-20). No template's own
  grams were outside a range.
- Steamed broccoli has less fiber per gram (2.5 vs 3.3%), so days reaching 40 g fiber need more
  of it and some lunches sat at the plate cap. Retunes: the fit now takes, of its aims (40 g fiber,
  else 1 lb of vegetables, then each with softer caps), the first that meets the day with every
  meal realistic, else the first that meets the day as before; scrambled eggs' apple may go down
  to 90 g (was 120), the half-apple step, so the snap no longer has to jump to a whole apple.
- One known miss, with numbers: overnight oats around the haystacks lunch locked after scrambled
  eggs. That lunch is now 930 kcal at 41% carbs (its rice tied to its beans; it was 789 kcal at
  38%), and every overnight oats bowl at its floors and caps (30 g oats, 30 g blueberries, 300 g
  soy milk, 75 g protein powder, 45 g chia) still brings 25% carbs, so the day lands at 30 / 33 /
  36 (carbs 1 point over). Lowering the oats floor to 20 g, more protein powder or chia, or
  fitting that day for 1 lb of vegetables first do not fix it either. The test records this one
  miss; every other meal fits around either locked meal.
- Sweep of all 231 breakfast x lunch pairs, round 3 (main) -> with steamed broccoli alone ->
  round 4: on target 231 -> 231 -> 231; every daily check 231 -> 231 -> 231; realistic 229 ->
  228 -> 231; household portions snap 229 -> 228 -> 229. Breakfast eaten twice: on target
  220 -> 219 -> 222, realistic 227 -> 226 -> 231, snap 172 -> 169 -> 178. Lunch eaten twice: on
  target 168 -> 169 -> 190, realistic 211 -> 212 -> 216, snap 192 -> 194 -> 205. Meals outside
  the rice band (fitted pairs and both eaten-twice variants): 442 fitted and 330 snapped -> 0
  and 0 (a property test also covers every suggested swap and swapping in rice or beans,
  re-fitted or not). Test floors raised to these counts: realistic 229 -> 231, breakfast twice
  on target 220 -> 222 and snap 172 -> 178, lunch twice snap 192 -> 205; snap stays 229.

Round 4 answers (2026-12-01):

1. The 1-point carbs miss (overnight oats around the locked haystacks lunch): accepted, stays
   pinned in the test.
2. Keep the fit's fallback to 1 lb of vegetables when the 40 g fiber aim leaves a meal unrealistic.

What changed:

- Fix suggestions move rice or beans only within the meal's ratio band: an amount that would
  leave it stops at the band's edge (was: dropped), e.g. more rice up to 1/3 of the beans.

## Working assumptions (to confirm with the user)

- Macro % is share of energy from protein (4 kcal/g), carbs (4 kcal/g, incl. fiber) and fat (9 kcal/g).
- Daily macro tolerance: within 2 percentage points of 30/30/40.
- Daily kcal (2026-12-22): 1770 is the ceiling, the floor stays 1750 (a 20 kcal range, was 50);
  one source, `TARGETS.kcal` in packages/plan/src/targets.ts, feeds the checks, the fit's aim
  (the middle, 1760), the fix suggestions and every label. Under it, pancakes + garbanzos-rice
  cannot reach 40 g fiber and 30% protein (it lands at 1774 kcal), the pancake breakfast around
  the locked eggs lunch lands at 1777 kcal, and fewer days with a lunch eaten twice snap to
  household portions (182 of 231, was 197).
- Nutrition values per 100 g from USDA FoodData Central via Statitrak's catalog unless noted per item.
- Fitting keeps each meal close to its recipe (2026-11-30): every template row has a role and
  absolute gram bounds in `packages/plan/data/meals.json` (for now the old 40%..3x of the recipe
  grams written out, vegetables 1x..3x, the shake's liquid 240-500 g; within the food's own range
  when it has one, since 2026-12-01; rice from 1/4 of the fewest beans to 1/3 of the most); a
  swapped-in row keeps its template row's bounds, an added row takes its food's range or else its
  role's (`data/ingredients.json`, `data/realism.json`). Rice stays at 1/4 to 1/3 of the beans in
  every meal with both (2026-12-01, a hard limit of the fit). Eggs, walnuts and
  fixed rows keep their grams. Each meal scales as a whole first; only a plate's flex rows (grain,
  legume, fat, protein) bend on their own. Never from a row's current grams.
- Meal caps (2026-11-30, data/realism.json, to tune after use): a shake of at most 700 g with at
  least 240 g and half its weight liquid, a plate of at most 1000 g (900 g until the seitan was
  weighed; 1000 g confirmed by the user, 2026-12-01), a soup of at most 1200 g, at least 25 g protein per
  meal (a third meal too). Each meal's kcal band is 0.8-1.2 times an even share of the day:
  40-60% with two meals, 27-40% with three (each copy of a meal eaten twice counts).
- Third meal and repeats (2026-11-30): no snack kind (the raw list says no snacks); a locked
  copy locks the meal it copies (one set of amounts).
- Household portions (2026-11-30, finer 2026-12-01, data/portions.json): steps 1/8 cup,
  1/2 serving, 1/2 can, whole eggs and cloves, 1/2 banana or apple, 1/2 tbsp, tsp, else 10 g;
  one continuous closing row; amounts stay in fitted grams when no mix keeps every check; a
  lunch eaten twice keeps its grams.
- Pasted and added rows (2026-12-01): a food's own range (data/ingredients.json) if it has
  one, else its role's (data/realism.json); seasonings and other roles without a range are kept
  as given, up to 60 g.

## Tech

- 2026-12-06, mobile pass (user: "run a pass to make sure it's mobile friendly"): on a narrow card
  (a phone) each ingredient row is two lines (full name and kcal; macros, grams and buttons),
  wide cards keep the table; every control 44 px to tap and every input 16 px on a touch screen
  (no iOS zoom); the meal select drawn as a field (WebKit ignored its height); viewport-fit=cover
  and interactive-widget=resizes-content; the paste dialog at the top on phones. `pnpm e2e` runs
  Playwright checks on the production build (phones, iPhone in WebKit, iPad). Not in `pnpm
  validate`: validate is the Cloudflare build command, whose image has no browser. Screenshots:
  jarvis storage artifacts, cooken-planner/mobile-pass.

- 2026-12-06, deploy (user): a static site on Cloudflare Workers static assets at plan.cooken.dev,
  built and deployed by Workers Builds from GitHub (repo root). cooken.dev is already on
  Cloudflare. wrangler.jsonc (assets only, Custom Domain), apps/planner/public/_headers,
  .node-version 24, wrangler pinned, `pnpm deploy:dry`; .wrangler/ ignored. Dashboard steps and
  the localStorage move (no export/import yet): docs/deploy.md.

- pnpm monorepo, Vite+ (`vp`), TypeScript 7, React 19.
- Styling: Tailwind CSS v4 via `@tailwindcss/vite` (user's choice, 2026-11-28). Palette tokens are CSS
  variables in `apps/planner/src/style.css` (light + dark), exposed to utilities with `@theme inline`.

## V2 (not now)

- 2026-11-29, "The LLM feature should be a V2. something we on right now." Idea: when the numbers
  are off, send the current day's meals, ingredients and targets to an LLM to propose a better
  plan. Its edits come back structured, are re-checked with the planner's own math, and are shown
  as a preview to accept. Not to be built now. Built per meal on 2026-11-30 as copy/paste (see
  Realistic meals, stage 6): no API call, the user pastes the prompt into an AI of their choice.
