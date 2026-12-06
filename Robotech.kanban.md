<!-- This is a Kanban Board file created with MD Kanban extension -->
<!-- GitHub: https://github.com/jebakumarj/md-kanban -->
<!-- VS Code Extension: Search "MD Kanban" in the extension store (ID: jeddak.md-kanban) -->

# Robotech Board

## Needs David

#### Pick a quality rung for each of the four models
<!-- id: task-1796516779050-0 -->
This is what the whole `asset-pipeline` branch exists to produce. The decision
record is `Decisions/0008-asset-quality-rungs.md`.

**How to look:** `npm run preview`, then `http://localhost:4173/compare/`. Each
model is a row; each cell in the row is the same model processed at a different
setting, lit identically, side by side. The cell badged **SHIPS TODAY** is what
the committed build currently serves. Nothing changes until you say so.

Markers that show where a rung deviates most from the source are **off by
default** — there is a toggle. They were cubes drawn in wireframe, which made
every one look like shattered geometry (Babylon draws triangle edges, so each box
face carried a diagonal); they are now billboarded rings. That was the "incorrect
orange cubes" you saw, not damage to the mesh.

**The rungs, measured:**

| Model | Rung | Bytes | Triangles | |
|---|---|---|---|---|
| VF-1 Veritech (hero) | tris-1000 | 2,461,212 | 132,574 | |
| | **tris-90000** | **2,546,525** | **147,118** | ships today |
| | tris-150000 | 2,715,806 | 175,803 | +169,281 |
| | tris-source | 2,947,973 | 231,189 | +401,448, no simplification |
| Queadluun-Rau | tris-10000 | 1,022,183 | 12,512 | −2,074,622 |
| | **tris-40000** | **3,096,805** | **39,774** | ships today |
| | tris-120000 | 8,006,082 | 119,994 | +4,909,277 |
| SDF-1 Macross | tex-256 | 868,975 | 10,454 | −152,194 |
| | tex-512 | 909,695 | 10,454 | −111,474 |
| | **tex-1024** | **1,021,169** | **10,454** | ships today |
| VF-1 fallback | **shipping** | **977,370** | 19,669 | only rung |

Today's four SHIPS TODAY rungs total exactly **7,641,869** bytes against a
**10,000,000** byte budget: **2,358,131 bytes of headroom**.

**Two things in that table worth your attention:**

1. **The hero's full-detail rung is affordable.** `tris-source` — no
   simplification at all, 231,189 triangles — costs 401,448 more bytes and still
   leaves 1,956,683 of headroom. If the hero looks better unsimplified, you can
   simply have it. I did not pre-pick it because 231k triangles is a frame-rate
   question as well as a byte question, and the flight core is where that gets
   felt.
2. **The Queadluun-Rau's top rung is the only one that does not fit.**
   `tris-120000` costs 4,909,277 more bytes against 2,358,131 of headroom. It is
   on the page so you can see what is being given up, not because it is
   available. Choosing it means cutting bytes elsewhere, and the cheapest place
   is the SDF-1's textures (see `task-1796496338880-7`).

**Measured, and the reason I am not claiming more than this:** on the hero, the
worst-deviating part deviates by exactly the same amount at 90,000 and at
150,000 triangles — p95 0.428% of model length, identical to the last digit. The
extra triangles improve the parts behind the worst case, not the worst case. Why
the simplifier stops there is not established. So the byte differences between
the hero's rungs are real and the quality differences may be smaller than the
numbers suggest. Your eye is the instrument here, not the table.

**What I need back:** one rung per model. Reply on this card or just tell me.
Changing a rung is a one-line settings edit plus `npm run assets`.

Once the rungs are picked, `task-1796470638192-2` deletes the comparison page and
its ~32 MB of candidates.

#### Queadluun-Rau ships as a chrome mirror - dropped specularGlossiness map
<!-- id: task-1796496251321-0 -->
Found by the Task 7 comparison page — the first defect in this project that
only a human-visible render could have caught. Confirmed independently against
the committed shipping asset, not just a candidate.

`public/assets/meltrandi/slice/scene.gltf` has one material, using
`KHR_materials_pbrSpecularGlossiness` with `specularFactor [1,1,1]` and
`glossinessFactor 1`. The source material also carries a
`specularGlossinessTexture` that varies those per pixel — and
`keepMaps: ['baseColor']` in `tools/assets/config.ts` drops it. With the map
gone the constants apply to the entire mech: energy conservation makes diffuse
≈ albedo × (1 − specular) ≈ 0, so the base colour contributes nothing and the
surface is a pure mirror. **In a scene with no environment texture it renders
solid black.**

Invisible to every automated check we have. The asset is well-formed, loads in
Babylon, sits inside the budget and passes the occupancy check. `stages.ts`
records the 366 KB that dropping the map saves as a win; on this model it is
the map that stops the whole mech being chrome.

Three ways out, in my order of preference:

| | Keep the map | Scale the factors down | Convert to metallic-roughness |
|---|---|---|---|
| Cost | +366 KB of 2,358,131 headroom | free | free, plus a baked texture |
| Fidelity | exactly what the author shipped | a guess at the author's intent | approximation, standard and well-trodden |
| Also fixes | this model | this model | drops a deprecated glTF extension |
| Risk | none | picking numbers by eye is David's channel, not mine | conversion artefacts, needs the same human eye |

**Recommendation: keep the map** for this model — the headroom is there, and it
is the only option that does not substitute someone's judgement for the
author's. Then consider the metallic-roughness conversion separately, because
`KHR_materials_pbrSpecularGlossiness` is archived in glTF and only the hero and
this model use it.

Not fixed inside Task 7: the task was the comparison page, and changing how
materials are processed alters how all four models look, which is David's
channel per `CONSTITUTION.md` §7. The right move is to fix it and put it on the
comparison page beside the current version.

Related: the environment-texture card, which is the other half of this.

#### Battle Stations music has no established licence
<!-- id: task-1796516879555-3 -->
**This is the one open licence exposure in the project**, and it is the only
item here that no agent can close — it depends on where the file came from,
which only you know.

`assets/audio/music/Battle Stations.m4a` plays on startup (`src/ui/music.ts`)
and is bundled into the deployed build. Its file metadata names
**TRONELAS MUSICA**. Nothing in this repo establishes what licence it carries.
`CREDITS.md` now records it as **"Unspecified — not cleared"** with a paragraph
saying explicitly that bundling it has not changed that, and that nothing in the
repo should be read as clearing it.

**Why it got more exposed, not less, this week.** `CREDITS.md` used to claim it
"ships with the game and must stay reachable from the UI" while sitting at the
repo root, linked from nothing. That claim is now true: the build emits it as
`credits.txt`, `index.html` links it, and `npm run credits:verify` fails the gate
if either stops being the case. So the uncleared entry is now a click away from
the game rather than buried in the repo. That is the right direction for the four
CC-BY models — an uncredited CC-BY asset is a silent breach — and it is why this
one line now wants an answer.

The four 3D models are fine: all CC-BY-4.0, all attributed in the form their
licences ask for, each with a `license.txt` travelling beside it in the build.
The placeholder sound effects are ours, synthesised from oscillators and
filtered noise. Neither needs anything from you.

**What would close this,** easiest first:

| | Cost | Result |
|---|---|---|
| You name the source and it is clearly usable | one line | record the licence, done |
| Replace with a track whose licence is known | an hour of looking | clean, and probably better |
| Cut the startup music | minutes | clean, loses something you liked enough to build a mute button for |
| Leave it | nothing now | a known-unlicensed asset in a deployed build with a public URL |

**Recommendation: tell me where it came from first.** Three of the four options
depend on that answer, and if it turns out to be licensed the whole item
evaporates. The project is permanently non-commercial and the audience is you and
a few friends, which lowers the stakes considerably — but "low stakes" is not the
same as "cleared", and `CONSTITUTION.md` §7 puts dependency and licence hygiene
squarely in the column I am meant to report rather than assume covered.

**Separate, trivial, same area:** the `Credits` link now sits top-left, mirroring
the music button top-right, sharing one CSS rule block. Nobody has looked at it
with your eye. Two-line change if it is wrong.

#### Constitution amendment: a measurement is a claim
<!-- id: task-1796517102886-4 -->
Write-up: `Decisions/0009-constitution-amendment-instruments.md`. Proposes one
four-sentence rule under §8 Practice. Project-wide and permanent, which is why
it is here rather than already in the file — §1 says the constitution is yours.

**The evidence.** Executing the asset pipeline produced **five instrument
defects** — a measuring tool reporting success on something broken. Four inside
one task's four fix rounds: a count of viewer objects standing in for GPU
contexts; a lit-pixel count that could not tell a correct render from a black
mirror; `engine.getFps()` frozen at 60 because the render loop had been
replaced; and a probe calling `getContext('webgl2')`, which *creates* a context
on a contextless canvas — it manufactured what it counted and was right only by
luck of timing.

The fifth was mine, as controller, while auditing the fix wave that fixed this
same bug class elsewhere. I read a UTF-8 file at the Windows locale default,
got mojibake, and came one check away from filing a defect against the
comparison page built for your eyes. The file was clean.

Every one of the five passed a review. Every one was written by the agent whose
work it was meant to verify.

**Why it needs a rule rather than more care.** The final review's closing
observation: the pattern has not gone, it has **retreated from the tests into
the comments and the decision records** — which this project treats as
authoritative. Three on this branch alone: a docblock claiming a texture resize
kept aspect ratio *and* snapped both edges to powers of two (arithmetically
impossible; the code silently stretched the image); `Decisions/0006` stating
185 MB of source assets when it is 114,340,014 bytes; `CREDITS.md` claiming it
"ships with the game and must stay reachable from the UI" while sitting at the
repo root linked from nothing. None is a code bug. All three are false
sentences in files we read as true.

`CONSTITUTION.md` §2 says state your assumptions and §6 says don't convert a
feel question into a metric. Neither covers this. The gap: **an agent may state
a measurement as fact with nothing holding it, and nothing objects.**

**The proposed rule, verbatim:**

> **A measurement is a claim, and the instrument is part of it.** A number you
> state as fact needs something that could not pass if it were false. This binds
> probes, manual measurements, comments, and the files in `Decisions/` — not only
> tests. An instrument written by the agent whose work it verifies is the weakest
> kind, so say what it cannot see. The cheap habit that catches most of it: after
> changing a thing, grep for the old name.

| | Take as written | Shorter version | Leave out |
|---|---|---|---|
| Cost to you | one read | one read plus an edit | nothing |
| Buys | binds comments and `Decisions/` explicitly, where the pattern went | the principle without the specifics that made it bite | nothing |
| Risk | longest single rule in a file that says it is short on purpose | agents read "claim" as "test"; records stay unpinned | five occurrences in two days, and counting |

**Recommendation: take it as written; if it is too long, cut the last sentence,
not the third.** The third sentence carries the finding. The last is a habit,
and habits live in `CLAUDE.md` anyway.

This card is also me doing what §8 asks — *"if a practice here is failing, say
so; that finding is worth as much as the feature"*. The practice did not fail,
but it has one hole, and it is the same hole five times.

## To Do

#### Codex/flight-core conflicts with merged main in four files
<!-- id: task-1796517621130-2 -->
`codex/flight-core` (7 commits, ~1,292 insertions, with tests) was built in
parallel off `1b0102f`, before the asset pipeline merged. Merging it into
current `main` (`21c56f2`) conflicts in **four files**:

| File | Why both sides touched it |
|---|---|
| `vite.config.ts` | flight-core adds 9 lines; main added `assetsDir: 'bundle'`, pinned ports, and the credits plugin import |
| `src/style.css` | flight-core restyles heavily (+166); main added the Credits link rule block |
| `index.html` | flight-core adds markup; main added the Credits link |
| `src/compare/viewer.ts` | both edited it |

Four more files changed on both sides without conflicting, so git will merge
them silently — worth an eye anyway: `src/main.ts`, `package.json`,
`package-lock.json`, `Robotech.kanban.md`.

**None of these is hard.** `vite.config.ts` and `index.html` are additive on
both sides. `src/style.css` is the only one needing a decision: main's Credits
link shares one rule block with the music button by design, and flight-core
restyles that area — so whoever resolves it should keep the pairing or
deliberately break it.

**Not resolved here on purpose.** `codex/flight-core` is someone else's branch
and has not had a review from me; resolving four conflicts in it unasked would
be editing their work. Say the word and I will review it and do the
integration.

Checked with `git merge-tree --write-tree main codex/flight-core`, so this is
the real conflict set and not a guess.

`codex/music-vitest` is already contained in `main` (its startup-music and
Vitest-collection work merged in), so only this one is outstanding.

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

---

**Update 2026-12-05, from Task 7.** Partially discharged, plus one new instance.

**Discharged for the asset pipeline and the comparison page.** Ruling 2 said
decoders must be local, never CDN. `tools/assets/decoders.ts` copies the six
decoder files out of the installed `@babylonjs/core` package into
`public/decoders/` (801,717 bytes) — they are the exact files the CDN serves,
so this is a path change, not a substitution. The comparison page both
configures the local path *and* installs a guard that refuses an off-origin
decoder fetch, which it exercises at boot: 139 resources loaded, zero
off-origin. The pattern is reusable by the game as-is.

`public/decoders/` is deliberately outside `public/compare/` so it survives
that directory's deletion.

**New instance, same root cause.** Babylon's default loading screen fetches its
logo from `cdn.babylonjs.com` when inline SVG is unavailable. Disabled on the
comparison page. The game will meet it too unless it also replaces the default
loading screen.

**Closing this card also requires** promoting `@babylonjs/loaders` from a
devDependency to a real dependency — the game needs the glTF loader at runtime,
and it is currently only installed for the pipeline's tests.

Update 2026-12-05, from branch game-loader-hardening. Discharged for the game
itself. src/render/decoders.ts points DracoDecoder.DefaultConfiguration and
MeshoptCompression.Configuration at /decoders/ on our own origin, and sets
SceneLoaderFlags.ShowLoadingScreen = false so the default loading screen - the
other cdn.babylonjs.com fetch, for its logo - is never raised. One call in
createScene: removeCdnDependencies(). Both decoders are configured even though
only vermillion/slice needs Draco and only vermillion/rig needs meshopt,
because the alternative is discovering meshopt on the day the rig loads.

Tests assert that Babylon 9.38.1's shipped defaults really are CDN urls and
that ours are not, and tools/assets/committed-output.test.ts asserts the four
urls match the filenames tools/assets/decoders.ts copies and that each file is
committed under public/decoders/. That join is the drift risk, since src must
not import from tools and so the filenames are stated twice.

Deliberately not copied from the comparison page: its Tools.ScriptPreprocessUrl
guard, which throws on an off-origin script url. Right for a review page where
a dead cell is the loud outcome, wrong for the game, where it would turn an
unconfigured Babylon helper into a run that cannot start.

Stays in To Do. Three things remain: no code path in the game loads a model
yet, so none of this has been seen in a browser; codex/flight-core configures
Draco inline in its own scene.ts and should call this module instead; and
babylonjs/loaders is still a devDependency, which that branch's runtime import
of the glTF loader requires promoting.

Fix round, same branch. The configuring call moved from createScene to
src/main.ts: it mutates Babylon's process-wide statics, takes no scene, and has
to precede any load, including one from a preloader that never builds a scene.
It no longer calls DracoDecoder.ResetDefault - once a decoder exists it has
captured its configuration, and meshopt has no reset at all, so the precondition
is stated instead of half-enforced. The call site is now pinned by a test
(src/main.test.ts, on main.ts's source text, since an entry module cannot run
headlessly).

Two CDN defaults remain in Babylon and are deliberately not covered, because
nothing in the game reaches them: KhronosTextureContainer2's jsDecoderModule
(cdn.babylonjs.com/babylon.ktx2Decoder.js) and BasisToolsOptions' transcoder
pair, both built from Tools._DefaultCdnUrl. Every committed texture is .webp, so
neither decoder is ever requested. The day textures go KTX2 or Basis this needs
a third entry in src/render/decoders.ts. Tools.ScriptBaseUrl is the broad lever
- GetBabylonScriptURL rewrites any url starting with that default host - but it
keeps the path, so the files would have to be served at Babylon's own paths.

**Merged to `main` as `d0a547b`** (2026-12-05). `npm run ci` on merged main:
exit 0, 23 files / 209 tests, slice unchanged at 7,641,869. Reviewed
independently; one Important finding — nothing verified that `createScene` and
`main.ts` actually call either module, so the flight-core rewrite of `scene.ts`
could have dropped both with a green CI — was fixed rather than deferred. Both
call sites now have tests, each confirmed red by deleting the call.

Stays in To Do: nothing in the game loads a model yet, so neither fix has been
exercised in a browser.

#### Hero skeleton may not render on low-end GPUs (90 bones)
<!-- id: task-1796447894029-1 -->
Found while probing Babylon's headless loader for the asset pipeline, not by
looking for it.

The hero rig's skeleton has 90 joints, which needs about 360 vertex uniform
vectors when bone matrices are stored as vertex uniforms. WebGL2 / GL ES 3.0
only guarantees a minimum MAX_VERTEX_UNIFORM_VECTORS of 256. On a device at
that minimum the mech silently fails to render - no error, no fallback, just an
invisible mech. That is a direct hit on the CONSTITUTION.md section 4 bar, and
section 7's "adverse-condition failures" category, which is mine to report and
not David's to notice.

Correction, 2026-12-05. This card used to say Babylon "warns on both vermillion
variants". It does not. Exactly one shipped variant carries a skin -
vermillion/rig, 90 joints - and every slice variant has zero skins. The game
loads slice. So the defect is DORMANT, not live: it fires the moment anything
loads rig. npm run assets prints one skin-joints warn, on vermillion/rig alone.

Implemented on branch game-loader-hardening. src/render/boneMatrices.ts sets
useTextureToStoreBoneMatrices on every skeleton in a scene: it sweeps the ones
already present and observes scene.onNewSkeletonAddedObservable for later ones,
so the call is correct whether it runs before or after a load. One line in
createScene, so the flight-core rewrite only has to keep it. Tests use a real
NullEngine scene and real Skeletons, and switch the flag off first so an empty
function could not pass. tools/assets/committed-output.test.ts pins that no
slice variant carries a skin, so the day that changes is visible, not silent.

Two findings. Babylon 9.38.1 already defaults the flag to true, so the module
is a guard against regression rather than a repair - the premise that Babylon
defaults to vertex uniforms is wrong for this version. And the flag cannot help
a device with no float textures, because isUsingTextureForMatrices is the flag
AND the caps; Babylon 9.38.1 warns about that case itself.

Stays in To Do: nothing in the game loads a skinned model yet, so none of this
has been seen in a browser, and the low-uniform-limit device is still unverified.

**Merged to `main` as `d0a547b`** (2026-12-05). `npm run ci` on merged main:
exit 0, 23 files / 209 tests, slice unchanged at 7,641,869. Reviewed
independently; one Important finding — nothing verified that `createScene` and
`main.ts` actually call either module, so the flight-core rewrite of `scene.ts`
could have dropped both with a green CI — was fixed rather than deferred. Both
call sites now have tests, each confirmed red by deleting the call.

Stays in To Do: nothing in the game loads a model yet, so neither fix has been
exercised in a browser.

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

#### Write the thin slice plan (the seven beats)
<!-- id: task-1796447064656-5 -->

#### Delete the comparison page and its candidates once rungs are picked
<!-- id: task-1796470638192-2 -->
Once David has picked the rungs, the comparison page and everything built for
it comes out. Recorded as a card because a review tool left in the tree becomes
permanent by default.

**Delete:**
- `public/compare/` — 151 files, ~31 MB of candidate glTF plus the viewer
  bundle.
- `public/compare.html` — the hand-written page.
- `src/compare/viewer.ts` — ~700 lines of browser code that nothing else
  imports.
- `tools/assets/compare/` — the builder, the deviation engine and their tests.
- The `assets:compare` script in `package.json`, and the `public/compare/`
  entries in `.prettierignore` and `eslint.config.js`.

**Keep:**
- `public/decoders/` and `tools/assets/decoders.ts` — deliberately outside
  `public/compare/` so they survive this deletion. They are the local-decoder
  fix the game needs; see `task-1796451762198-7`.
- Whatever rung David picks, written into `tools/assets/config.ts`.

**Before deleting**, lift anything the game wants out of `viewer.ts` rather
than copy-pasting it later: `configureDecoders` and the procedural
`neutralEnvironment` are both game-relevant, and the environment one is tied to
the card about PBR metals rendering black. Note that `configureDecoders`
installs a global `Tools.ScriptPreprocessUrl` that *throws* on an unexpected
script URL — correct for a review page where a failed cell is the right
outcome, wrong for the game, where it would break play. Adapt, do not copy.

Deleting `public/compare/` does not reclaim the git history it occupies. That
was a deliberate trade (Ruling F12): the Vercel preview can only serve what the
branch carries, and the repo already tracks `assets/source` for the same
reason.

#### Nothing runs npm run ci automatically - no GitHub Actions
<!-- id: task-1796471703592-1 -->
`package.json` has a `ci` script (`rimraf dist && check && lint && test && build`,
with `assets` being inserted by the asset pipeline's Task 8). There is no
`.github/` directory, so nothing ever runs it except an agent or David typing it.

Why it matters: the asset pipeline is about to start committing generated output
to the repo (`Decisions/0006`). The guarantee that makes that safe is that the
committed bytes are what the pipeline actually produces — which is only checked
if something checks it. A workflow running `npm run ci` plus
`git diff --exit-code public/assets` on every push would hold that line for free.

Not urgent, and deliberately not folded into the pipeline plan — that plan ships
a working command, and wiring CI is its own small piece of work. Flagged under
`CONSTITUTION.md` §7: dependency and build hygiene is the agent channel to
report, and David should not have to notice this one himself.

#### Babylon test shims leak across test files once src/render has tests
<!-- id: task-1796472025329-8 -->
`tools/assets/babylon.ts` makes Babylon run headless in Node for the asset
pipeline's load check. To do that it mutates three process-wide things and never
restores them: `globalThis.XMLHttpRequest` (a `file://` shim),
`Tools.LoadScript` (replaced with a registry that resolves one script from
`node_modules` and refuses everything else), and `Logger.LogLevels`.

Harmless **today**, and verified so during the Task 6b review: no test under
`src/` imports Babylon — `src/core/loop.test.ts` is the only one that exists —
and `vitest.config.ts` runs with per-file isolation, so the mutations cannot
reach another test file.

It stops being harmless the day `src/render` gets tests. A render test that
imports Babylon in the same process as an asset-pipeline test would inherit a
fake `XMLHttpRequest` and a script loader that refuses every URL, and the
failure would look like a Babylon bug rather than test pollution.

Cheapest fix when that day comes: have the shims return a restore function and
call it in a `finally`, or move them behind a vitest `setupFiles` entry scoped
to `tools/`. Do not fix it now — there is nothing to fix against, and the
pipeline genuinely wants them installed for its whole run.

Found by the Task 6b reviewer, not by the implementer.

Update 2026-12-05: that day has arrived. src/render now has two test files that
import Babylon (boneMatrices.test.ts builds a real NullEngine scene). The full
suite passes, 21 files and 202 tests, so per-file isolation is still holding the
line and there is still nothing to fix - but the precondition this card was
waiting on is gone, so the next render test that fails oddly should suspect this
first.

#### The game needs an environment texture or every PBR metal renders black
<!-- id: task-1796496251502-3 -->
The other half of the Queadluun-Rau mirror finding, and the more general
problem. A Babylon PBR material with no environment texture in the scene has
nothing to reflect, so anything metallic and glossy renders black rather than
metallic. This is not specific to the Queadluun-Rau — it is how PBR works, and
it will apply to every mech in the game.

The Task 7 comparison page builds a tiny procedural environment in code so the
models are visible. That is a page-grade fix and should not be mistaken for a
game-grade one: the flight core needs a real decision about environment
lighting, which is both a look question (David's channel) and a byte-budget
question (an `.env` or HDR cubemap is not free).

Worth settling when the flight core lands rather than after, because it changes
how every model reads and `CONSTITUTION.md` §8 calls this class of choice cheap
once and brutal to retrofit.

#### Sdf1 ships ~1 MB of uncompressed geometry - cheapest unclaimed byte win
<!-- id: task-1796496338880-7 -->
Found while ruling on a wrong claim in my own Task 7 brief. I had written that
texture resolution dominates sdf1's bytes; it does not.

The sdf1 slice is 1,021,169 bytes from only 10,454 triangles, and
`tools/assets/config.ts` sets `compress: 'none'` for it. Measured by the Task 7
implementer, dropping its textures 1024 -> 256 px saves 15% of the file; the
other 85% is uncompressed vertex data. The arithmetic agrees independently —
10,454 triangles with attribute seams is roughly 1 MB of positions, normals and
UVs at 32 bytes a vertex, which is essentially the whole file.

So turning on draco or meshopt for sdf1 is the cheapest unclaimed byte win in
the pipeline, and it is a config line.

**Deliberately not done yet.** There is 2,358,131 bytes of headroom under the
10 MB budget, so it buys nothing today, and changing compression while David is
being asked to judge the current candidates would invalidate what he is
looking at. Worth doing the moment the budget gets tight — or when the SDF-1
needs to share the budget with anything new.

One caveat for whoever picks this up: draco quantization is lossy, and the
SDF-1 is a 1,210 m object, so quantization error scales with its size. Check it
on the comparison page rather than on the byte count alone.

#### Capture the intermittent post-format Vitest collection failure
<!-- id: task-1796503225590-1 -->
One historical npm run ci failed to collect immediately after formatting. No independent reproduction yet. If it recurs through the canonical launcher, capture cwd, command, versions and stack before retrying.

## In Progress

## Done

#### Build the asset processing pipeline
<!-- id: task-1796444584918-9 -->
Plan: `docs/superpowers/plans/2026-12-04-asset-pipeline.md`. Eight tasks, pure
npm toolchain, no Blender. Executed subagent-driven on branch `asset-pipeline`.

**Done 2026-12-05. Merged to `main` as `21c56f2` (59 commits).** `main` is merged
locally and **not pushed** — pushing `main` was the one thing not authorised, so
it waits on David. The branch is pushed at `438ca3c`, so the Vercel preview
reflects the final state.

`npm run ci` on merged `main`: exit 0, 18 files / 183 tests. Slice
**7,641,869 of 10,000,000** bytes, **2,358,131 headroom** — unchanged across
five fix rounds and two fix waves, which is the only reason to trust it. One
expected warn (`skin-joints`, card `task-1796447894029-1`).

Not counted in that total: `public/decoders/` is 801,717 bytes, ~251 KB of it a
mandatory Draco fetch before the hero draws anything. The budget measures
geometry and textures, not bytes over the wire. Now stated at `checkBudget`
itself and pinned by a test.

**Reviews:** eight task reviews, four fix rounds on Task 7 alone, one
whole-branch review (no Critical, eight Important), one fix wave closing all
eight, one scoped re-review verifying it, then three residual Minors fixed
rather than shipped. Two of those three were live on this machine, not
hypothetical: `tools/dev-server.mjs` matched a path *prefix*, so running
`npm run dev` here would have killed a Vite running in `Robotech-flight` or
`Robotech-music` — both real sibling worktrees.

**Every ruling** taken on David's behalf is in
`Decisions/0007-asset-pipeline-rulings.md`, including where I was wrong. The
git-ignored ledger it came from is deleted, by design.

**What this branch produced that still needs David** — four cards in
`Needs David`: the rung choice (`Decisions/0008`), the Queadluun-Rau chrome
mirror, the unlicensed startup music, and a proposed constitution amendment
(`Decisions/0009`).

Decisions made during execution that outlive the plan:
- **KTX2 is cut** (`CutList.md`). Every encoder path needs an external binary or
  browser-only WASM, and the no-external-binaries rule exists so the pipeline
  runs on a fresh clone and in CI. WebP already moved textures from dominant
  cost to minor one.
- **Per-part collapse detection is cut** (`CutList.md`). The occupancy grid
  proves region-scale loss only — about one lost part in six — because the
  hero's 201 parts interpenetrate. The check is named `region-occupancy` for
  what it can actually prove, with a test asserting the blindness.
- The hero stays at ~147k triangles. Three experiments (error ceiling,
  pre-welding, join-by-material) each failed to move it; the limiter is
  attribute seams inside each part. Why the simplifier stops there is not
  established.
- Models are normalised to real-world scale via a wrapper node, so the SDF-1
  sits at 85× a Veritech with no loss of vertex precision. Figures in `Canon.md`.
- `vite.config.ts` `assetsDir` is `bundle`, not the default `assets`, so hashed
  bundle chunks cannot collide with hand-placed model directories. David's call.
- Texture resizing now holds true aspect ratio and snaps only the long edge. The
  old code snapped both edges to powers of two and stretched anything whose
  ratio was not already one — dormant today because every current source texture
  is square, live the moment a non-square one is downloaded.
- `CREDITS.md` now actually ships: emitted as `credits.txt`, linked from the UI,
  and `npm run credits:verify` fails the gate if either stops being true.

#### Vite's bundle output moved out of the /assets/ namespace
<!-- id: task-1796488518094-0 -->
**Decided 2026-12-05: David chose `assetsDir: 'bundle'`** — the recommended
option. Done in `vite.config.ts`, one line plus the comment explaining why the
bundle moved rather than the models.

The namespaces are now clean: `dist/bundle/` holds Vite's hashed chunks and the
CSS, `dist/assets/` holds only `manifest.json` and the four model directories.
Verified after the change: `npm run ci` exit 0, 133/133 tests, slice still
7,641,869 of 10,000,000 bytes, `dist/assets/` still 71 files / 13,582,410 bytes
with `license.txt` travelling, and `dist/index.html` references `/bundle/…`.

Our model URLs are unchanged, which was the point — `manifest.json` is committed
and already names them.

**Original write-up, for the record.** Found while verifying that a Vercel
preview would actually serve the processed models. The deploy worked, but
carried the models mixed in with Vite's own bundle output, because Vite's
default `build.assetsDir` is `assets` and the pipeline writes to `public/assets/`.
Nothing collided and no name was close to colliding, so it was a latent hazard
rather than a live bug — but it decided asset URLs for the whole game, which is
wider than the task that found it (`CONSTITUTION.md` §2), and §8 names the asset
pipeline as a foundational cost that is cheap to settle once and brutal to
retrofit. The alternative considered and not taken was moving our output to
`public/models/`, which reads more naturally but changes every asset URL,
the manifest, both ignore files and every loader path.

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

#### Play Battle Stations on game startup with a HUD mute button
<!-- id: task-1796503026623-6 -->
Loops at startup or on the first gesture if autoplay is blocked. DOM music button supports mouse and keyboard. Both autoplay paths and mute/unmute verified in Chromium.

#### Vitest intermittently fails to collect any suite on this machine
<!-- id: task-1796473234470-7 -->
Two agents hit this independently while building the asset pipeline, so it is
reproducible enough to matter and not yet understood.

**Symptom:** every test file fails to collect at once, with
`Vitest failed to find the current suite`. Nothing is wrong with the tests — the
same files pass on the next run with no change.

**The two sightings:**
1. `npx vitest run <fileA> <fileB>` fails reliably. Bash resolves the working
   directory with a lowercase drive letter (`c:/Users/...`), vitest loads its
   module graph twice off the two casings, and both files fail to collect. The
   same files pass under `npm test`.
2. One `npm run ci` run immediately after `prettier --write` failed all 12
   suites this way, did not recur, and the next run was green.

Sighting 1 has a plausible cause and a workaround (use `npm test`, not `npx
vitest run` with explicit paths). Sighting 2 is unexplained — possibly the same
drive-casing root cause, possibly a race against files being rewritten.

**Why it is worth fixing rather than tolerating:** `npm run ci` is now the gate
on committed generated output (`Decisions/0006`), so a test run that fails for
environmental reasons trains whoever sees it to re-run until green. That habit
is how a real failure gets waved through. A flaky gate is worse than a slow one.

Likely fix: pin the working directory casing in `vitest.config.ts`, or set
`test.dir` explicitly so resolution cannot depend on how the shell spelled the
drive.

Confirmed lowercase Windows cwd breaks collection on Vitest 4.1.12. npm test and test:watch now canonicalize paths before importing Vitest. Use npm test -- <paths> for targeted runs. All 157 tests passed with lowercase cwd. Post-format sighting tracked separately.

#### Write the flight core plan
<!-- id: task-1796447064558-8 -->
Plan: docs/superpowers/plans/2026-12-05-flight-core.md. Covers the first playable handling preview, device input, chase camera and live tuning against placeholder geometry.

#### Build playable flight core and handling preview
<!-- id: task-1796505341153-0 -->
Playable on branch codex/flight-core. Vercel preview: https://robotech-git-codex-flight-core-david-baldie-s-projects.vercel.app (Vercel sign-in). Compare Baseline and Tighter camera via Tune flight; use Restart pass to repeat.

#### Fly the processed Veritech past the SDF-1 with centered A/D rolls
<!-- id: task-1796513755013-4 -->
Flight preview uses the shipped hero and SDF-1 meshes. A/D roll left/right about the fighter centerline. Verified both directions in Edge with hardware acceleration.
