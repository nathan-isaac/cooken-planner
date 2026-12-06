# Deploying to plan.cooken.dev

The planner is a static site: Vite builds `apps/planner/dist`, and Cloudflare serves it as a
Worker with static assets only (no Worker script). Workers Builds builds and deploys it from
GitHub on every push to `main`. Checked against the Cloudflare docs on 2026-12-06.

## What is in the repo

| File                           | What it does                                                                                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wrangler.jsonc`               | Worker `cooken-planner`, assets from `./apps/planner/dist`, Custom Domain `plan.cooken.dev`. No `not_found_handling`: the app is one page at `/` with no client routes, so an unknown path is a plain 404.     |
| `apps/planner/public/_headers` | Copied into `dist` by the build. `/assets/*` (hashed names) cached a year, immutable; `/` revalidates (ETag); every response gets a CSP, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. |
| `.node-version`                | `24`: the Node major for the build image (it has 24.22.1).                                                                                                                                                     |
| `package.json`                 | `packageManager: pnpm@12.21.0` (the build image uses exactly this), `wrangler` pinned to an exact version, `pnpm deploy:dry`.                                                                                  |
| `pnpm-workspace.yaml`          | `allowBuilds`: esbuild and workerd (pulled in by wrangler) may not run install scripts; wrangler deploys without them, and a frozen install does not stop to ask.                                              |

## Cloudflare dashboard, once

Before you start: `cooken.dev` is a zone in the same Cloudflare account (it is), and
`plan.cooken.dev` has no CNAME record (a Custom Domain cannot be created over one). Push the repo
to GitHub first.

1. **Workers & Pages > Create application**, then the **Import a repository** (Git) option, and
   pick **GitHub**. Authorize the Cloudflare GitHub app for this repository only, and select it.
2. **Project / Worker name: `cooken-planner`**. It must match `name` in `wrangler.jsonc`, or the
   build fails ("The name in your Wrangler configuration file ... must match the name of your
   Worker").
3. **Build settings** (later under the Worker's **Settings > Build**):
   - **Git branch**: `main`
   - **Build command**: `pnpm install --frozen-lockfile && pnpm validate`
   - **Deploy command**: `pnpm exec wrangler deploy` (the default `npx wrangler deploy` works too:
     both run the pinned wrangler from `node_modules`)
   - **Preview command** (non-production branches): `pnpm exec wrangler preview`
   - **Root directory**: leave empty (the repo root holds `wrangler.jsonc` and the pnpm workspace)
   - **Build variables**: none needed. Node comes from `.node-version` and pnpm from
     `packageManager`. If you ever want to force them: `NODE_VERSION=24`, `PNPM_VERSION=12.21.0`.
   - **API token**: leave as created by the dashboard.
4. **Save and Deploy.** The first deploy also creates the Custom Domain `plan.cooken.dev` from
   `routes` in `wrangler.jsonc` (DNS record and certificate are made by Cloudflare). To check or add
   it by hand: the Worker's **Settings > Domains & Routes > Add > Custom Domain**.
5. **Preview builds** (optional): **Settings > Build > Branch control > Enable Preview Builds**.
   Other branches and pull requests then build with the same build command and get a preview URL
   instead of going live.
6. **Build watch paths** (optional): **Settings > Build**. The default (`*`) builds on every
   change, which is right while the repo holds only this app.

### A red build never deploys

The build command runs `pnpm validate`: the USDA catalog check, format, lint, types, all tests,
then the Vite build, in that order. Workers Builds runs the build command, then the deploy
command; its docs do not spell out that a failed build skips the deploy. It does not matter here:
each build is a fresh clone, where `apps/planner/dist` exists only once every earlier step passed,
so a deploy after a red build has no assets directory to upload and fails too.

## Troubleshooting

- "The Cloudflare application detection logic has been run in the root of a workspace instead of
  targeting a specific project": wrangler found no config and tried to guess the app, which it
  refuses to do at a pnpm workspace root. The first build (from `1ca6f13`, before
  `wrangler.jsonc`) failed this way with `npx wrangler deploy` (wrangler 4.171.0). With
  `wrangler.jsonc` at the repo root, wrangler reads it and never guesses: checked from a clean
  clone on Node 24.22.1 with `pnpm install --frozen-lockfile`, `pnpm validate`, then
  `npx wrangler deploy --dry-run`, with the pinned wrangler and with 4.171.0. Keep **Root
  directory** empty so the build runs where `wrangler.jsonc` is.
- "The name in your Wrangler configuration file ... must match the name of your Worker": the
  Worker in the dashboard must be called `cooken-planner`.

## Locally

- `pnpm deploy:dry`: `wrangler deploy --dry-run`, reads `dist` and the config, needs no Cloudflare
  account or token. Run `pnpm build` first.
- Serve the built site with its headers:
  `pnpm exec wrangler dev --port 5198 --ip 127.0.0.1 --compatibility-date 2026-11-30`. The flag is
  needed only until wrangler's local runtime knows the config's `compatibility_date` (2026-12-06;
  wrangler 4.168.0 knows up to 2026-11-30). The deployed Worker uses the config's date.

## Moving your plan to the new address

The day you are editing lives in the browser's localStorage, per origin. At `plan.cooken.dev` the
planner starts empty: nothing carries over from `127.0.0.1:5190`. There is no export or import yet.
By hand: on the old address, open the browser's developer tools, copy the value of the
localStorage key `cooken-planner:day:v2`, and set the same key on `plan.cooken.dev`, then reload.

## Notes

- The page loads its two typefaces from Google Fonts (the CSP allows `fonts.googleapis.com` and
  `fonts.gstatic.com`), so every visit sends a request to Google. Self-hosting the fonts would
  remove that and tighten the CSP to `'self'` only.
