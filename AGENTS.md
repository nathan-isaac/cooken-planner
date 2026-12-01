# Cooken Planner - agent guide

Plans one day of the user's meals (breakfast + lunch, an optional third meal) from their
ingredients, rules and meal list.

- Read [docs/notes.md](docs/notes.md) first; keep work focused on it.
- Raw user data in [docs/raw/](docs/raw/) is the source of truth. Never edit those files; add new dated files instead.
- Record every new key note the user gives in docs/notes.md.
- Everything is measured in grams.
- Expect pivots: keep code simple and data-driven (nutrition and meals are data, not code).

## Layout

- `apps/planner` - the web UI (React, Tailwind CSS v4, Vite+).
- `packages/plan` - pure planning logic: nutrition math, daily checks, fitting a day around chosen or locked meals. Unit-tested.
- `packages/plan/data` - nutrition table (per 100 g, source per item), meal templates, and the
  user's batch recipes (`recipes.json`), each computed into an ingredient.
  USDA foods name a Statitrak catalog id (`"usda"`); run `pnpm usda` after changing one
  (see docs/usda-catalog.md). `usda.generated.json` is generated: never edit it by hand.

## Commands

- `pnpm dev` - dev server on http://127.0.0.1:5190
- `pnpm validate` - check (fmt + lint + types) + typecheck + test + build. Must pass before a change is done.

## Rules

- Never add a git remote, push, or merge without explicit approval.
- No co-author lines in commits.
