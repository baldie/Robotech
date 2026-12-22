# 0006 — How processed assets reach the deployed build

**Date:** 2026-12-05
**Status:** Decided by the agent executing the asset pipeline plan, under
`CONSTITUTION.md` §2. Reversible. Flagged to David rather than parked, because
parking it would have blocked the comparison page he is waiting on.

## The question

`npm run assets` writes web-ready glTF to `public/assets/`, which Vite serves at
the site root. That directory is git-ignored. Vercel builds from the git branch.
So unless something changes, the deployed build has no assets and the comparison
page renders four empty canvases.

This surfaced as an ordering defect in the plan: Task 7 ends by pushing for a
Vercel preview, but Task 8 is the task that un-ignores `public/assets/`.

## Options

| | Commit the processed output | Run the pipeline in the Vercel build |
|---|---|---|
| Repo size | +7.6 MB per change in settings; no-op otherwise, since the pipeline is byte-deterministic (proven) | unchanged |
| Build time | unchanged — Vercel just serves files | +~8s of pipeline, every deploy (see correction below) |
| Deploy reliability | deployed bytes are exactly the bytes the sanity checks passed locally | a pipeline failure, a `sharp` binary problem on Vercel's build image, or a wasm load failure becomes a *deploy* failure |
| Reviewability | the diff shows when assets changed | asset changes are invisible in git |
| Fresh clone | `npm run dev` works immediately | must run `npm run assets` first |

## Decision

**Commit the processed output.** Task 8 un-ignores `public/assets/`, as the plan
and the `.gitignore` comment already intended.

The deciding factor is `CONSTITUTION.md` §7: *"Keep playing cheap. The deployed
build stays working. Anything that raises the cost of him sitting down and
playing is a defect."* Putting a 110 MB asset pipeline, a native `sharp` binary
and three wasm modules on the critical path of every deploy is exactly that —
it converts any pipeline fragility into "the game is down". Serving committed
files cannot fail that way.

The repo already tracks ~~185 MB~~ **114,340,014 bytes (109.0 MiB)** of
read-only source under `assets/source/` — see correction 3 below — so 7.6 MB of
output is not what makes this repo large.

## Consequences, and the one exception

**Ordering:** Task 8 runs **before** Task 7's push. The un-ignore has to exist
before a preview can carry assets.

**Comparison candidates are the exception.** The comparison page needs several
degraded copies of each model — tens of megabytes of artifact that exists to
answer one question once, then never matters again. Those go to `public/compare/`,
not `public/assets/`, for two reasons:

1. `checkBudget` sums `public/assets/` against the 10 MB slice budget. Letting
   review artifacts into that directory would make the budget check meaningless.
2. They are deletable. `public/assets/` is permanent; `public/compare/` is not.

Once David has picked a rung per model and those settings are in `config.ts`,
`public/compare/` and the `compare.html` page get deleted. A board card tracks
that so it does not quietly become permanent. (Done 2026-12-06, #13; see
`Decisions/0008`.)

## Correction, 2026-12-05 — inputs to this decision that were wrong

Facts that came in after this was written. Recording each rather than editing
silently, because a decision record that quietly keeps a disproven premise is
worse than no record. Items 1 and 2 came from Task 8; items 3 and 4 from the
whole-branch review before merge.

**1. The pipeline takes about 8 seconds, not minutes.** The table above
originally read "+minutes, every deploy, forever" for the build-time cost of
generating in Vercel. That was my estimate, never measured, and it was wrong by
roughly two orders of magnitude. The honest position is that build time is a
*weak* argument here, not a strong one.

**What still stands:** the deploy-reliability argument, which was always the
load-bearing one. Generating in the build puts a native `sharp` binary and three
wasm modules on the critical path of every deploy, so a dependency problem on
Vercel's build image stops being "assets are stale" and becomes "the game is
down". §7 makes that a constraint. The decision does not change, but it now rests
on one argument instead of two.

**This reversal is available and cheap.** If the repo weight ever bites, the
route is: drop `public/assets/` back into `.gitignore`, prepend `npm run assets`
to the Vercel build command, delete `npm run assets:verify`. Under
`CONSTITUTION.md` §3 that is a decision in its own right — it goes to
`Needs David`, not a silent edit.

**2. `vite build` copies `public/` into `dist/`, so the deployed build carries
more than the budget measures.** `vermillion/rig` is 5.9 MB and sits outside the
10 MB slice budget by the plan's own definition, so deployed asset weight is
~13.5 MB, and once the comparison page lands it will be far more.

This is not a budget violation. The budget exists for time-to-first-play, and
bytes the browser never fetches do not cost that — the game downloads what it
references, not what is deployed. But two things follow:

- Nothing should report deployed weight as though it were the budgeted number.
- `public/compare/` will add tens of megabytes to every deploy while it exists,
  which is a second reason the cleanup card (`task-1796470638192-2`) is not
  optional housekeeping.

**3. The source tree is 109 MiB, not 185 MB.** Measured: 103 files,
**114,340,014 bytes** = 109.0 MiB = 114.3 MB. The 185 MB above was never
measured. This is a wrong number inside the document whose other correction is
about a wrong number, which is its own argument for the rule: state what holds a
measurement, or do not state the measurement. Nothing holds this one either —
the source tree is read-only and changes only when a model is added — so the
figure carries its measurement date rather than a test.

**What still stands:** the conclusion, unchanged and by a wider margin than
claimed. 7.6 MB of committed output against 109 MiB of committed source is
6.7%, so output weight is still not what makes this repo large.

**4. The budgeted number omits a mandatory fetch, in the other direction.**
Correction 2 says nothing should report deployed weight as though it were the
budgeted number. The inverse holds too: `checkBudget` sums manifest entries
only, so `public/decoders/` (801,717 bytes deployed, of which 250,989 —
`draco_wasm_wrapper_gltf.js` plus `draco_decoder_gltf.wasm` — **must** be
fetched to draw the hero at all, since `vermillion/slice` is `compress:
'draco'`) and `public/assets/manifest.json` (5,104 bytes, uncounted by the check
that reads it) are both invisible to it. A first load is 7,897,962 bytes
(7.90 MB), or 8,159,573 (8.16 MB) where WebAssembly is unavailable and the
512,600-byte JavaScript decoder is fetched instead.

**The budget is not breached** on either path, and the logic is deliberately
unchanged — this is a scope-of-claim correction. The figures are pinned against
the files on disk by `tools/assets/budget.test.ts` and restated at `checkBudget`
itself, so they cannot drift from what is deployed.

## Revisit if

- Vercel build minutes stop being free or the repo becomes painful to clone, in
  which case moving generation into the build is the lever — but it should be
  moved to a Vercel *build cache* step, not re-run per deploy.
- The asset set grows enough that committed output dominates the repo. At that
  point the real answer is a CDN or a release asset, not either option above.
