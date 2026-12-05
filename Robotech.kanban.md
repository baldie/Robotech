<!-- This is a Kanban Board file created with MD Kanban extension -->
<!-- GitHub: https://github.com/jebakumarj/md-kanban -->
<!-- VS Code Extension: Search "MD Kanban" in the extension store (ID: jeddak.md-kanban) -->

# Robotech Board

## Needs David

#### Vite's bundle output and the game's models share the /assets/ namespace
<!-- id: task-1796488518094-0 -->
Found while verifying that a Vercel preview would actually serve the processed
models. The deploy works â€” `dist/assets/` carries all 71 files, 13,582,410
bytes, `license.txt` included. But it carries them **mixed in with Vite's own
bundle output**:

```
dist/assets/
  index-DF7DGSLs.css          <- Vite
  basisTextureLoader-*.js     <- Vite
  manifest.json               <- ours
  meltrandi/ sdf1/ veritech/ vermillion/   <- ours
```

Vite's default `build.assetsDir` is `assets`, and the pipeline's output is
served from `/assets/` too. Nothing collides today, and no name is at risk of
colliding soon, so **this is a latent hazard rather than a live bug.**

**Why it is worth your call rather than mine.** It decides asset URLs for the
whole game, which is wider than the task that found it (`CONSTITUTION.md` Â§2),
and Â§8 names the asset pipeline as a foundational cost that is cheap to settle
once and brutal to retrofit across every screen. It is also cheap right now and
gets steadily less cheap: the manifest, the loader paths and the comparison page
all bake these URLs in.

Two fixes, both small:

| | Change Vite's `assetsDir` | Move our output to `public/models/` |
|---|---|---|
| Touches | `vite.config.ts`, one line | `config.ts`, the manifest, `.gitignore`, `.prettierignore`, every loader path |
| Our asset URLs | unchanged (`/assets/...`) | all change |
| Reads naturally | `/build/` for bundler output | `/models/` for models |

**Recommendation: change Vite's `assetsDir`** (to `build` or `bundle`). It is
one line, nothing references those hashed filenames by name, and it leaves our
asset URLs â€” already written into a committed manifest â€” alone.

Not done unilaterally because the blast radius is wider than the task, and
because it could not be independently reviewed while the account was out of
usage credits. Either option is reversible.

## To Do

#### Game depends on cdn.babylonjs.com to show any mech
<!-- id: task-1796451762198-7 -->
Found while probing Babylon's loader for the asset pipeline.

Every processed model marks its compression extension as REQUIRED
(KHR_draco_mesh_compression on the hero slice, EXT_meshopt_compression +
KHR_mesh_quantization on the rig). Babylon fetches those decoders from
https://cdn.babylonjs.com/<version>/ by default. The URLs do currently
return HTTP 200, so this is not broken today - it is an availability
dependency on a third party for the game to show anything at all.

If that CDN is blocked, slow, or down, the mech does not appear. Corporate
networks and aggressive blockers are the realistic cases, and the bar in
CONSTITUTION.md section 4 is a friend clicking a link on an unknown device.

Fix: serve the decoders from our own origin and point Babylon at them.
    DracoDecoder / DracoCompression.Configuration -> local .wasm + wrapper
    MeshoptCompression.Configuration -> local meshopt_decoder.js
The npm packages already ship the files - draco3d has draco_decoder.wasm
and draco_decoder_nodejs.js. Copy them into public/ in the asset pipeline
or via a Vite plugin, so they deploy with the build and version together.

Related and separate: Babylon cannot load these decoders at all outside a
window or a worker ("Cannot load script ... outside of a window or a
worker"), which is why the pipeline's own headless load check has to
configure local decoders explicitly. That part is handled inside the
asset pipeline plan.

#### Hero skeleton may not render on low-end GPUs (90 bones)
<!-- id: task-1796447894029-1 -->
Found while probing Babylon's headless loader for the asset pipeline, not by
looking for it.

Babylon warns on both vermillion variants: the hero's skeleton has 90 bones,
which needs about 360 vertex uniform vectors when bone matrices are stored as
vertex uniforms. WebGL2 / GL ES 3.0 only guarantees a minimum
MAX_VERTEX_UNIFORM_VECTORS of 256. On a device at that minimum the mech
silently fails to render - no error, no fallback, just an invisible mech.

That is a direct hit on the CONSTITUTION.md section 4 bar: a friend clicks a
link on an unknown device and is playing within seconds. It is also section 7's
"adverse-condition failures" category, which is mine to report and not David's
to notice.

Fix is one line wherever the game loads a skinned model:
    skeleton.useTextureToStoreBoneMatrices = true
It belongs in the game's model loader, not the asset pipeline, which is why it
is a card and not a pipeline task. Do it when the hero is first loaded into a
scene - the flight core plan.

Verify on a device reporting a low uniform-vector limit, or by clamping the
limit in a test. Task 6 of the asset pipeline is being told to surface
Babylon's own load warnings as sanity findings, so this class of problem gets
caught automatically from then on.

#### Tracer bullet — thin end-to-end playable run
<!-- id: task-1796432836374-2 -->

#### Lock UI/menu design language and input abstraction early
<!-- id: task-1796432836467-7 -->

#### Review current SOTA agent tooling and capabilities
<!-- id: task-1796432836751-1 -->

#### Decide the destruction model for city combat
<!-- id: task-1796438364509-5 -->
Not now. Voxels would allow destructible cities but David dislikes the blocky
look against a cel-shaded cartoon target. The thin slice is in space, so this
does not need answering yet. Revisit when city combat is real.

#### Stage the launch deck
<!-- id: task-1796441886924-8 -->
Breach is now a portal plane, so only the deck is left. SDF-1 is confirmed in
attack configuration so the arm exists, but a 10k-triangle hull will not have a
flight deck. Either model a small deck prop or stage the shot tight enough that
a generic platform reads as one. Try the cheap option first.

#### Write the flight core plan
<!-- id: task-1796447064558-8 -->

#### Write the thin slice plan (the seven beats)
<!-- id: task-1796447064656-5 -->

#### Delete the comparison page and its candidates once rungs are picked
<!-- id: task-1796470638192-2 -->
`public/compare/` holds tens of megabytes of deliberately degraded copies of
each model, and `public/compare.html` is the page that shows them side by side.
Both exist to answer one question once: which quality rung each model should
ship at.

Once David has picked a rung per model and those values are in
`tools/assets/config.ts`, delete both. See
`Decisions/0006-deploying-processed-assets.md` â€” committing the processed output
is deliberate and permanent for `public/assets/`, but explicitly **not** for
`public/compare/`.

Left undone, this quietly becomes 30+ MB of permanent repo weight that looks
like it is load-bearing.

#### Nothing runs npm run ci automatically - no GitHub Actions
<!-- id: task-1796471703592-1 -->
`package.json` has a `ci` script (`rimraf dist && check && lint && test && build`,
with `assets` being inserted by the asset pipeline's Task 8). There is no
`.github/` directory, so nothing ever runs it except an agent or David typing it.

Why it matters: the asset pipeline is about to start committing generated output
to the repo (`Decisions/0006`). The guarantee that makes that safe is that the
committed bytes are what the pipeline actually produces â€” which is only checked
if something checks it. A workflow running `npm run ci` plus
`git diff --exit-code public/assets` on every push would hold that line for free.

Not urgent, and deliberately not folded into the pipeline plan â€” that plan ships
a working command, and wiring CI is its own small piece of work. Flagged under
`CONSTITUTION.md` Â§7: dependency and build hygiene is the agent channel to
report, and David should not have to notice this one himself.

#### Babylon test shims leak across test files once src/render has tests
<!-- id: task-1796472025329-8 -->
`tools/assets/babylon.ts` makes Babylon run headless in Node for the asset
pipeline's load check. To do that it mutates three process-wide things and never
restores them: `globalThis.XMLHttpRequest` (a `file://` shim),
`Tools.LoadScript` (replaced with a registry that resolves one script from
`node_modules` and refuses everything else), and `Logger.LogLevels`.

Harmless **today**, and verified so during the Task 6b review: no test under
`src/` imports Babylon â€” `src/core/loop.test.ts` is the only one that exists â€”
and `vitest.config.ts` runs with per-file isolation, so the mutations cannot
reach another test file.

It stops being harmless the day `src/render` gets tests. A render test that
imports Babylon in the same process as an asset-pipeline test would inherit a
fake `XMLHttpRequest` and a script loader that refuses every URL, and the
failure would look like a Babylon bug rather than test pollution.

Cheapest fix when that day comes: have the shims return a restore function and
call it in a `finally`, or move them behind a vitest `setupFiles` entry scoped
to `tools/`. Do not fix it now â€” there is nothing to fix against, and the
pipeline genuinely wants them installed for its whole run.

Found by the Task 6b reviewer, not by the implementer.

#### Vitest intermittently fails to collect any suite on this machine
<!-- id: task-1796473234470-7 -->
Two agents hit this independently while building the asset pipeline, so it is
reproducible enough to matter and not yet understood.

**Symptom:** every test file fails to collect at once, with
`Vitest failed to find the current suite`. Nothing is wrong with the tests â€” the
same files pass on the next run with no change.

**The two sightings:**
1. `npx vitest run <fileA> <fileB>` fails reliably. Bash resolves the working
   directory with a lowercase drive letter (`c:/Users/...`), vitest loads its
   module graph twice off the two casings, and both files fail to collect. The
   same files pass under `npm test`.
2. One `npm run ci` run immediately after `prettier --write` failed all 12
   suites this way, did not recur, and the next run was green.

Sighting 1 has a plausible cause and a workaround (use `npm test`, not `npx
vitest run` with explicit paths). Sighting 2 is unexplained â€” possibly the same
drive-casing root cause, possibly a race against files being rewritten.

**Why it is worth fixing rather than tolerating:** `npm run ci` is now the gate
on committed generated output (`Decisions/0006`), so a test run that fails for
environmental reasons trains whoever sees it to re-run until green. That habit
is how a real failure gets waved through. A flaky gate is worse than a slow one.

Likely fix: pin the working directory casing in `vitest.config.ts`, or set
`test.dir` explicitly so resolution cannot depend on how the shell spelled the
drive.

## In Progress

#### Build the asset processing pipeline
<!-- id: task-1796444584918-9 -->
Plan: docs/superpowers/plans/2026-12-04-asset-pipeline.md. Eight tasks, pure npm
toolchain, no Blender. Executing subagent-driven on branch `asset-pipeline`.

**Status 2026-12-05: Tasks 1-6a done and committed. Task 6b in flight.**

Ledger (the authoritative record, git-ignored):
`.superpowers/sdd/2026-12-04-asset-pipeline/progress.md`. Trust it and `git log`
over anyone's recollection.

Where the budget landed: 185.9 MB of source â†’ **7,641,869 bytes** slice-only
against a 10 MB budget, 2.84 MB of headroom. The `rig` variant is excluded from
that total by the plan. Determinism proven by running the whole pipeline twice
and hashing every output.

Decisions made during execution that outlive the plan:
- **KTX2 is cut** (CutList.md). Every encoder path needs an external binary or
  browser-only WASM, and the no-external-binaries rule exists so the pipeline
  runs on a fresh clone and in CI. WebP already moved textures from dominant
  cost to minor one.
- **Per-part collapse detection is cut** (CutList.md). The occupancy grid proves
  region-scale loss only â€” about one lost part in six â€” because the hero's 201
  parts interpenetrate. The check is named `region-occupancy` for what it can
  actually prove, with a test asserting the blindness. David's eye on the Task 7
  comparison page is the better detector.
- The hero stays at ~147k triangles. Three experiments (simplifier error ceiling,
  pre-welding, join-by-material) each failed to move it; the limiter is attribute
  seams inside each part, not the simplifier's settings. `targetTriangles` is a
  request the simplifier overshoots; `maxTriangles` is the separate ceiling.
- Models are normalised to real-world scale via a wrapper node, so the SDF-1 sits
  at 85Ã— a Veritech with no loss of vertex precision. Figures and sources are in
  Canon.md.

Still to come: 6b (Babylon runtime load check), 7 (the side-by-side comparison
page â€” this is the one that needs David's eye, and it ships as a Vercel preview
off this branch), 8 (budget check + wire `assets` into `ci`), then the final
whole-branch review.

## Done

#### Choose game platform & tech
<!-- id: task-1796430131587-1 -->
Decided 2026-12-04. Single-player 3D roguelite in the browser: Babylon.js,
Vite, TypeScript, Vercel. Non-commercial, shared as a URL.
Full write-up: Decisions/0001-platform-and-tech.md

#### Extend kanban.py with column creation
<!-- id: task-1796434468085-2 -->
Done 2026-12-04. kanban.py gained two commands: body (set or append a card's
description, stdin via -) and column (create a column, --before to position it).
28 tests pass.

#### Add constitution
<!-- id: task-1796429692377-0 -->
Done 2026-12-04. CONSTITUTION.md at the repo root, imported by CLAUDE.md so it
loads automatically. Design: docs/superpowers/specs/2026-12-04-constitution-design.md

#### Create CLAUDE.md pointing at constitution and canon
<!-- id: task-1796432836088-2 -->
Done 2026-12-04. CLAUDE.md imports CONSTITUTION.md and indexes the repo.
AGENTS.md added for non-Claude harnesses. Canon.md created as a stub so the
pointer is not dangling; populating it is still open.

#### Ingest PocketSquire Retro
<!-- id: task-1796429709357-8 -->
Done 2026-12-04. Lessons encoded in CONSTITUTION.md rather than summarised:
felt verdict outranks measured, do not convert feel questions into metrics,
protect David's visual/feel channel, pay foundational costs early, flag unused
capabilities, keep a cut list. The retro stays in Artifacts as source material.

#### Start a running cut list document
<!-- id: task-1796432836557-5 -->
Done 2026-12-04. CutList.md at the repo root, seeded with the native-builds cut
from Decisions/0001. Agents append without asking.

#### Add .gitignore line-ending rules (.gitattributes)
<!-- id: task-1796430544073-2 -->
Done 2026-12-04. All text normalised to LF, bat/cmd/ps1 kept CRLF, binary types
marked. core.autocrlf was true on this machine and had already made kanban.py
CRLF in the working tree; refreshed it.

#### Scaffold Vite + TypeScript + Babylon.js project
<!-- id: task-1796432836184-9 -->
Done 2026-12-04. Vite + TypeScript + Babylon.js 9.38.1, placeholder scene
building and serving. src/core is engine-free and lint-enforced; 6 tests pass.
Build output is a static dist/ ready for Vercel. See Decisions/0002.

#### Set up Vercel deployment
<!-- id: task-1796432836279-0 -->
Done 2026-12-04. Live at https://robotech.baldie.ai - DNS resolves via
cname.vercel-dns.com, valid cert, http redirects to https with a 308, security
headers from vercel.json all present. Pushes to main now deploy themselves.

#### Create repo
<!-- id: task-1796429700139-3 -->
Done 2026-12-04. github.com/baldie/Robotech, main pushed and wired to Vercel.

#### Pick the hero Veritech model
<!-- id: task-1796440647490-0 -->
Done 2026-12-04. David picked A, the armoured fighter by Crusty Bread. B is the
same airframe unarmoured - kept in mind as a future armour-shedding state, not
discarded. See Decisions/0004.

#### Download the three chosen models
<!-- id: task-1796441099340-8 -->
Done 2026-12-04. All three in assets/source as glTF with licence files.

#### Write the thin slice spec
<!-- id: task-1796438364321-1 -->
Source material: docs/seed-braindump.md (David's verbatim words, 2026-12-04).
Slice is the SDF-1 launch through to the hull breach. No weapons, no damage.

#### Script asset post-processing before the 20th asset
<!-- id: task-1796432836658-9 -->
Superseded by "Build the asset processing pipeline", which is the plan and the execution of exactly this. Closed rather than deleted so the original intent stays visible: script the processing before hand-tuning assets one at a time becomes the habit.

#### Create Canon.md — Robotech canon reference for agents
<!-- id: task-1796432835989-9 -->
