# 0007 — Every ruling made while executing the asset pipeline plan

**Date:** 2026-12-04 to 2026-12-05
**Status:** A record, not a proposal. These are decisions an agent took on
David's behalf while executing `docs/superpowers/plans/2026-12-04-asset-pipeline.md`
under `CONSTITUTION.md` §2. All are reversible. Read this to find anything you
disagree with; each entry says what it costs if it was wrong.

**Why this file exists.** The execution ledger lives in a git-ignored workspace
that gets deleted when the plan closes. A decision that dies with the workspace
was a decision made in secret. §2 says *"authority without visibility is how the
general goes blind"*, so the rulings outlive the scratch space they were made in.

---

## Pre-flight: conflicts found in the plan before any code was written

Eleven conflicts, found by scanning every pair of tasks that share a file or an
interface. The plan is an argument; the spec is the authority.

| # | The conflict | Ruling | Cost if wrong |
|---|---|---|---|
| F1 | `tools/` was not type-checked at all — the root `tsconfig` is browser-shaped, so `fs`, `process` and `Buffer` would not resolve and `npm run check` would never see the pipeline | Add `tsconfig.tools.json` and make `check` run `tsc` twice. A second file rather than a widened `include`, to keep the browser config browser-shaped | A second config to keep in step; recoverable by merging them |
| F2 | Where processed output lives in git. Review Focus 4 implies `public/assets/` is tracked, but Task 1 writes 110 MB of unchanged source there | Git-ignore it for Tasks 1–7; Task 8 un-ignores and commits **after** the budget check proves it is under 10 MB. The deploy stays dumb | 10 MB of binary in git history; reversible by moving generation into the Vercel build |
| F3 | The determinism test as written would copy 110 MB twice | Run it on `veritech` only — 1 MB, 0 images. The property is proved either way | A determinism bug specific to a skipped model; Task 8's full run catches it |
| F4 | Nothing in the config drove `compressTextures`, so the function had no caller and no test | Add `textureCompress` to `VariantConfig`, `'webp'` everywhere | The budget is missed at WebP; it was not — textures went from dominant cost to minor |
| F5 | `compressTextures` was mandated with no test | Add the round-trip and zero-texture tests to the brief rather than let the implementer invent them | — |
| F6 | **Pipeline stage order was stated nowhere**, yet three tasks' assertions only coexist in one order | Fix the canonical 12-stage order and carry it in every dispatch | Parts land at the origin or the rig loses channels; Task 6's checks are the net |
| F7 | `checkOutput` needed a source measurement nothing produced | Task 6 adds `measureSource`, called on the source document before any stage runs | — |
| F8 | The Draco load check would have passed for the wrong reason — Babylon defaults to a CDN, so under vitest with no network *every* Draco load fails, turning the "decoder unavailable" test green and the "well-formed asset" test red | Configure the decoder to local npm WASM, never a CDN | A deployed build that silently needs the network to show a mech |
| F9 | Task 6 needed `package.json` and its Files block omitted it | Task 6 may modify `package.json` | — |
| F10 | Task 7 Step 7 is an external publish, which normally stops the run | Push the feature branch so Vercel builds a preview, never main. Pre-authorised by §7 | — |
| F11 | `npm run ci` ordering, and that `prettier --check .` means every task's `tools/` code must be format-clean or CI breaks | Task 8 inserts `assets` after `test`, before `build` | — |

**F2 and F10 contradicted each other and I did not notice for two days.** F10
said push for a preview at Task 7; F2 said the assets are not committed until
Task 8. Together those mean the preview deploys a page with no assets. The
pre-flight scan is supposed to catch exactly this class of conflict and it
checked task pairs against each other, not *its own rulings* against each other.
Caught later only because I went looking for whether the handover would actually
work. Written up as `Decisions/0006`; the fix was to run Task 8 before Task 7.

---

## Rulings made during execution

**Variants.** Only the hero gets a `rig` variant. The other three models are
static, so a rig variant would be a byte-for-byte duplicate. §4: cut variety,
not volume. *Cost: one line in `config.ts` if a later task needs one.*

**KTX2 texture compression is cut** (`CutList.md`). The plan said to reach it
"toktx-free via the library's own bindings". No such bindings exist — every
encoder path needs an external binary or browser-only WASM, and the
no-external-binaries rule exists so the pipeline runs on a fresh clone and in
CI. WebP had already moved textures from the dominant cost to a minor one.
*Cost: GPU memory, which the file-size budget never measured.*

**Female Power Armor at 16.75 m, recorded as contested.** Sources disagree
(16.75 / 17.1 / 18.8) and both Robotech-specific sources were unreachable. Used
the best-sourced figure and wrote the disagreement into `Canon.md` rather than
presenting a guess as settled. *Cost: up to 12% off against the hero, visible
only when the two share a frame; one config value.*

**Scale normalisation uses a wrapper node.** Lets the SDF-1 sit at 85× a
Veritech with no loss of vertex precision. *Cost: none found.*

**The longest-axis agreement is a coincidence, so it gets a check.**
`measureLongestAxis` and the cited real-world figures only agree while the
longest axis happens to be the cited one. Added a check that each model's
longest axis is the *expected* axis, so a future model with extended wings is
caught instead of silently mis-scaled.

**Pivot is config-driven and centred, not based.** An implementer had hardcoded
a base pivot for every model; in a space game with no up or down that makes a
mech rotate about its feet like swinging on a rope.

**The 90-bone skeleton is not this plan's bug.** The fix is one runtime flag in
the game's model loader. Board card raised, and Task 6 was told to surface
Babylon's own warnings as sanity findings — which turns the whole class of
problem into something the pipeline catches rather than something an agent
happens to notice.

**Per-part collapse detection is cut** (`CutList.md`). `joinByMaterial` destroys
primitive identity, so an occupancy grid is all that is left, and measurement
says it proves region-scale loss only — roughly one lost part in six. The check
is named `region-occupancy` for what it can actually prove, with a test
asserting the blindness so nobody reads green as assurance. *The mitigation is
David's eye on the comparison page, which is why that page was told to make the
three worst-distorted parts findable.*

**Both decoder paths must resolve locally, never from `cdn.babylonjs.com`** —
headless in the pipeline, and in the browser on the comparison page. The game's
own CDN dependency is a separate board card; the pipeline must not become a
second instance of it. *Cost if wrong: the one page David must open depends on a
third party being up.*

**`@babylonjs/loaders` is a devDependency.** The game does not ship the
pipeline's checks.

**10 MB read as 10,000,000 decimal**, the stricter reading. The plan did not
disambiguate. Current total 7,641,869, so the choice changes when the alarm
fires, not today's outcome.

**Comparison candidates go to `public/compare/`, never `public/assets/`**, and
never into `manifest.json`. `checkBudget` sums manifest entries, so review
artifacts in there would make the budget meaningless. `public/compare/` is
deletable; `public/assets/` is permanent.

---

## Findings I elevated above the reviewer's severity, and why

Twice a reviewer filed something Minor that I made gating. Both paid for
themselves immediately, which is the argument for doing it:

1. **"State the check's blindness at the check, not only in `CutList.md`."**
   Writing the demanded test exposed that the implementer's own measurement was
   invalid — their probe had run against a model with no images at all. The
   check turned out to be materially *stronger* than reported: missing images
   are caught, only decoding is absent.
2. **"Test the guard that protects committed output."** Writing that test found
   a live bug in the guard: `.trim()` was stripping the leading space from
   `git status --porcelain`, so a modified file read as `M` instead of ` M`.
   The guard carrying the whole safety argument for `Decisions/0006` was
   already subtly wrong, and only a test could see it.

---

## Where I was wrong

Recorded because the pattern matters more than the individual errors.

- **The triangle target.** I reasoned the simplifier's target was a ceiling
  approached from above. It is a request that gets *overshot*, with overshoot
  shrinking as the target rises. My ruling made the hero 28,685 triangles
  *heavier* and left the warning firing. Corrected by adding a separate
  `maxTriangles` ceiling.
- **A centroid-proximity alternative for collapse detection.** Killed correctly
  by a reviewer: in interpenetrating panels, geometry exists near any centroid
  whether or not that panel survived. Equally blind.
- **"The pipeline takes minutes."** It takes about 8 seconds. This was an
  argument in `Decisions/0006`, and losing it leaves that decision resting on
  one argument instead of two. Corrected in place rather than quietly fixed.
- **A stale interface list** pasted into two dispatches, naming an export that
  is module-private and a function that does not exist. Caught by the
  implementer both times.
- **A guard mechanism that cannot work.** I told Task 8 to verify committed
  output with `git diff --exit-code`, which cannot see newly created files
  because they are untracked — so my guard would have passed on exactly the
  drift it existed to catch. Caught and replaced by the implementer.

**All five have one signature:** a number or mechanism I never actually
measured, which matched what I expected, and which nothing pinned. Two
implementers made the same class of error, and in both cases writing a demanded
test exposed it. The standing rule this produced: **a claim stated as fact must
be pinned by something that could not pass if the claim were false — and that
applies to probes and manual measurements, not just to tests.**

---

## Rulings made during Task 7's four fix rounds

Task 7 built the comparison page — the one artifact on this branch made for
David's eyes rather than for a test. It took four fix rounds, each with an
independent scoped re-review, which is more than every other task combined.

**F12: the comparison candidates are committed, ~32 MB of git history and all.**
A Vercel preview can only serve what the branch carries, and the page exists to
be opened in one click. The repo already tracks 114 MB of `assets/source`, so
the marginal cost of history is small against a precedent already set. *Cost if
wrong: ~32 MB of permanent history for an artifact that is deleted once the
rungs are picked. The deletion card is `task-1796470638192-2`.*

**F13: the sdf1 row stays as built, and my own rationale for it was wrong.**
I told the implementer that texture resolution dominates sdf1's bytes.
Measurement: dropping 1024px to 256px saves 15%. The other 85% is uncompressed
geometry. The row is still the right row — texture resolution is the only
dimension that *varies* for a 10k-triangle model — but the reason I gave for it
was false. *Cost if wrong: none to the page; the false premise is corrected
here and on the board.*

**F14: sdf1's real byte lever becomes a new card, not a Task 7 change.** Board
card `task-1796496338880-7`. Roughly 1 MB of uncompressed geometry is the
cheapest unclaimed byte win on the branch, and it is out of Task 7's scope.

**F15: the plan-mandated duplication in `compare/build.ts` stands.** A reviewer
filed the duplicated stage order as Important. The plan mandates it so the
comparison path cannot drift under a change to the shipping path. Only the
sha256 pin was required. *Cost if wrong: two places to edit when a stage
changes, which the pin catches.*

**F16: `decoders.ts` tests elevated from Minor to gating.** It is the module
that stops the one page David must open from depending on a third-party CDN.

**F17: Ruling 4 contradicted Step 3 of my own brief; the implementer resolved
it correctly.** The second time two of my own rulings contradicted each other
inside one dispatch. *This is the cost of rulings as a mechanism: they
accumulate and they are not checked against each other. The mitigation is that
implementers are told the brief is authoritative and to surface conflicts,
which is what happened both times.*

---

## Rulings made closing the branch

**The re-review package excludes `public/compare/viewer.js`.** The generated
package was 4,852,920 bytes, of which ~4.76 MB was that one built bundle —
17,196 changed lines of esbuild output from a 46-line change to its TypeScript
source. The package names the file and says what produces it; everything else
is inlined, at 94,208 bytes. *Cost if wrong: drift between the committed bundle
and its source goes unreviewed. `npm run ci` rebuilds it, and the re-reviewer
was told how to check parity.*

**The final re-review ran on the most capable model, against the skill's own
guidance** that scoped re-reviews of small fix diffs take a cheap-to-mid tier.
It was the gate on a conditionally-authorized merge, there is no second fix
wave, and the diff turned on three judgment calls rather than transcription — a
licence claim, a destructive kill guard, and a change to texture geometry. It
earned the choice: it overturned a finding (see M3 below) and found a live
false-positive in the kill guard. *Cost if wrong: one expensive review seat.*

**M3 was refused, and the refusal was right.** The final review said
`output.codeSplitting` is "not a Rollup or Vite option — it is inert" and that
`inlineDynamicImports` is the real knob. On the installed Vite 8.4.1 /
Rolldown 1.3.4 the reverse holds: `codeSplitting` is the current typed option,
`inlineDynamicImports` is deprecated in its favour and is *ignored* when
`codeSplitting` is set. Implementing the finding as written would have swapped a
live option for a deprecated one. Verified independently against the installed
packages by the re-reviewer, not taken on the fix agent's word. *What this costs
if the verification is itself wrong: one inert config line.*

**The rung decision does not pre-pick the hero's unsimplified rung**, although
§2 authority would allow it and it is affordable in bytes. 231,189 triangles is
a frame-rate question that playing the flight core answers and no measurement
does; §6 forbids converting a feel question into a metric. *Cost if wrong:
David reads one more row of a table than he needed to.*

**Three residual Minors were fixed before merge rather than filed.** The
re-review cleared the branch to merge with them open. Two of them were not
worth shipping: a path-prefix match that would kill a Vite running in a sibling
directory named after a branch — which is exactly how git worktrees are named,
in a repo that uses them — and a Credits link that 404s under `npm run dev`,
the cheapest path for David to sit down and play. *Cost if wrong: one more
small commit on a branch that was already clean.*

---

## Where I was wrong — continued

**The brief-export error reached five occurrences**, not the two recorded
above. Three times I named something as an export that was module-private or
absent; twice I omitted real exports from a list that said "exports exactly".
Every one was caught by an implementer or reviewer reading the actual file.
**The rule this produced: grep the export before it goes in a brief.** A list
of names is a claim like any other.

**I parked a presentation defect on the one artifact built for David's eyes.**
The deviation markers were coarse, and I deferred the fix with "revisit once
David can see where they land". David then opened the page and hit exactly
that — the markers read as orange cubes wrongly embedded in the mesh. The park
was wrong in kind, not just in timing: a presentation defect on the artifact
whose entire purpose is presentation is not a Minor.

**And my diagnosis of it was half right.** I said the marker boxes were too
large. Measurement said a fitted box is not smaller, and the real cause was
that Babylon's wireframe draws *triangle* edges, so every box face carried a
diagonal and a cluster read as shattered geometry. The fix was to stop drawing
boxes, not to shrink them.

**Five instrument defects, each reporting success on something broken.** Four
inside Task 7's fix rounds: a count of viewer objects standing in for a count
of GPU contexts; a lit-pixel count that could not distinguish a correct render
from a black mirror; a frozen `engine.getFps()` reading 60 because the render
loop had been replaced; and a context probe calling `getContext('webgl2')`,
which *creates* a context on a contextless canvas — it manufactured what it
counted, and returned the right answer only by luck of timing.

The fifth was mine, while auditing the fix wave that fixed this exact bug
elsewhere. I read `public/compare/index.json` with Python's `open()` and no
encoding argument, so it decoded UTF-8 at the Windows locale default of cp1252
and produced mojibake. I read that as the comparison page's row headings being
corrupted and came within one check of filing it as a finding against the
artifact built for David's eyes. Checking the bytes settled it: the file is
valid UTF-8, and a scan of every tracked text file found **zero** with invalid
UTF-8.

**The standing rule, restated to cover what it kept escaping:** a measurement
is a claim, the instrument is part of the claim, and a claim needs something
that could not pass if it were false. This applies to probes, to manual
measurements, to comments, and to decision records like this one — not only to
tests. The final review's own closing observation was that the pattern had
*retreated* from the tests into the comments and the records, which this repo
treats as authoritative. It is still retreating. It went next into the
controller's own measuring tool.
