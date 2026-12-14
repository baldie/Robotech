# tools/release

Rules for deploys, the release gate and the measuring tools, moved here from the root `CLAUDE.md` (#1422). The root
file and `CONSTITUTION.md` still apply.

## Commands

| Command | What it does |
|---|---|
| `npm run credits:verify` | Fails if the build does not serve `CREDITS.md` and link it |
| `npm run release:boot-check -- <url> [--profile desktop\|phone\|all]` | Loads a build headless, waits for it to draw, flies 30 s, fails on errors, as a desktop window. The release gate runs it. **Phone checks are off by default** (#1430): `PHONE_CHECKS=1` or `--profile phone\|all` also boots it as a phone (`tools/release/devices.ts`: Pixel 7, touch) launched by a tap and flown by two thumbs, its touch controls inside the screen and apart; the release gate and CI never do |
| `npm run audio:check [-- <url or ?query>]` | Plays the built game headless and checks the engine audio is not broken: context runs after the launch press, throttle and boost move the level, no silence, no clipping, mute mutes, both codecs decode, and the intruder sounds on its own (a second launch with `?engine=off`, skipped with `?intruder=off`). Serves `dist/` on a free port unless given a URL. ~2–3 min; not in `ci` or the release gate (#109) |
| `npm run perf` | The frame-time trend (#1431). Serves `dist/`, flies one fixed seeded city route for 30 s on the fake clock with real rendering, and prints the median and p95 real frame time, draw calls and active meshes against the median of the last 10 `main` runs. `-- --record` (main's `Perf trend` job) appends the run to `perf/main.jsonl` on `decision-media` and, when p95 or draw calls rise more than 25%, posts one comment naming the commit range on the pinned performance issue (`PERF_ISSUE`, else an open issue titled "Performance…"). A trend, never a gate: it exits non-zero only when it could not measure. `--dry-run` shows what it would store and post; `--seconds`/`--frame-ms` take a shorter look that is never recorded. `npm run build` first |
| `npm run budget` | The first-play budget (#1432). Serves `dist/` gzipped as the host does, loads it in headless Chromium on DevTools' Fast 3G with a 4x CPU slowdown, and measures the bytes on the wire and the time until the first frame and until the player can fly (loading line gone, launch armed), listing the largest assets on that path. Exits 1 when a number passes `tools/budget/first-play.json`, naming the assets that grew; `-- --update` takes today's numbers plus 10% as the new budget (say why in the PR). ~70 s. Independent of the phone check (#1430). `npm run build` first |

**Chromium for the Playwright tools** (#873). Every tool launches it through
`launchChromium()` in `tools/release/chromium.ts`: set `CHROMIUM_PATH` to use
another browser binary; with it unset, a container's newest
`/opt/pw-browsers/chromium*` is used only when Playwright's own is missing.

## Deploys

**Overnight: merges, no builds** (David, 2026-12-12, #944). Merges keep landing on `main` all night, but Vercel builds nothing from 22:00 to 06:00 America/Los_Angeles: `vercel.json`'s `ignoreCommand` runs `tools/release/quiet-hours.mjs` (plain `.mjs`, Pacific hour from `Intl`; exit 1 builds, exit 0 skips; non-`main` refs never build). A skipped build shows in Vercel as Canceled. At 06:05 Pacific, the morning run of the one deploy workflow, `.github/workflows/deploy-catch-up.yml` (cron 13:05 and 14:05 UTC, one of which is 6 AM Pacific; `tools/release/catch-up.ts`, #1416), asks Vercel for one production build of `main`'s head through `POST /v13/deployments`, unless that commit already has a production build that was not skipped. The release gate then boot-checks and promotes it as usual. A morning run does not wait out the batch window, and still runs with `BATCH_MINUTES = 0`. A `workflow_dispatch` run is a morning run that skips the hour check, but the build it starts still meets the quiet-hours rule, so during quiet hours Vercel skips it.

**Deploy batching** (#1014). In the day, a burst of merges makes at most one production build per `BATCH_MINUTES` (8, in `tools/release/batch.mjs`), not one per merge. The Ignored Build Step skips a build of `main` when another production build of `main` started inside the window, reading the commit statuses Vercel posts on GitHub (no token; if it cannot read them, it builds). The same workflow, `.github/workflows/deploy-catch-up.yml` (`tools/release/catch-up.ts`), on every push to `main` and CI completion on `main` (its catch-up runs: a newer one cancels a waiting older one, never a morning or dispatch run; nothing in quiet hours), waits out the window and asks Vercel for one production build of `main`'s head if it has none, so the head deploys within about 9 minutes of its merge. The merge sweep's cap counts Vercel production builds in the last 24 h, not merges. `BATCH_MINUTES = 0` brings back one build per merge.
