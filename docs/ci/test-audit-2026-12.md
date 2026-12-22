# Test audit, December 2026 (#1118)

David, 2026-12-12: "when you change the audio file for the gun, we shouldn't be
running visual tests." This audit covers two things: what a PR runs (fixed in
`tools/ci/scope.ts`) and whether the tests earn their time.

Timings were taken locally on 4 cores (the size of a GitHub runner),
`vitest run --reporter=json`, every test but the bakes, on `main` at c0f4b05.
Sweeps summed to 1,219 s and ci:fast's tests to 310 s across 495 files. Summed
file time is not wall time: 4 workers run files side by side.

## 1. What a PR runs now

| Tier | Before | After |
|---|---|---|
| visual | any `src/`, `public/`, `CREDITS.md` change, audio included | never for a **pixel-inert** file: sound, prose, `CREDITS.md`, `tools/autonomy`, tests |
| sweeps | all 52 files, every PR | only the sweeps whose import closure holds a changed file; all of them for the deps, the compiler, the Vitest config, the gate, and every push to `main` |
| docs-only PR | the whole `ci` job (~15 min) | `npm run lint` only (format and lint) |
| asset tier | unchanged | unchanged |

**Why audio is pixel-inert.** `tools/visual/capture.ts` steps a fake clock and
takes screenshots. No shot listens, so a sound cannot change a pixel. The one
way it could is through code that draws using a value from the audio layer.
scope.ts finds those files from the imports (value imports, not `import type`)
instead of keeping a list. Today it finds:

| Audio file | Not inert because |
|---|---|
| `src/core/audio/carAlarm.ts`, `assets/audio/sfx/loops.json` | the hazard lamps blink with the alarm's clip and loop points (`core/city/hazards`) |
| `src/core/audio/film.ts`, `engine.ts` (film imports it) | the cassette insert waits out the film clip (`core/cassette/cassette`) |
| `src/core/audio/mutePrefs.ts` | the menu's mute buttons are labelled from it (`ui/music`) |
| `src/core/audio/city.ts`, `liftChime.ts` | `render/city` reads values from them (sound events). Probably harmless, but kept out to be safe |

The one place it trusts the code without checking is the sound wiring:
`src/main.ts` and `src/ui/*Audio.ts` import from the audio layer only to pass
values to the sound players. Every `core/audio` value that `main.ts` imports was
read for this audit; all of them go to a player or a mute/hush call. A sound
file imported as a URL (`.ogg`/`.m4a`/`.wav`/`.mp3`) is never a pixel.

**What it gives up.** An audio module that throws at boot would no longer fail
the PR's visual job. ci:fast still imports it, `main` runs every shot on every
push, the release gate boot-checks the build, and `npm run audio:check` plays it.

### Before and after, real past PRs

GitHub job times (seconds) from each PR's own CI run. "After" is that run with
the skipped steps removed. Sweeps scale by their share of the local sweep time.

| PR | Change | Before: jobs, wall | After: jobs, wall |
|---|---|---|---|
| #1106 | overheat WAV: `src/core/audio/overheat.ts`, `assets/audio/…`, `tools/audio/sfx-loops.ts`, `CREDITS.md` | ci 678 (ci:fast 187, sweeps 384, assets 67, build 26) + 3 visual shards 206–304. **Wall 11 m 18 s, ~24 runner-min** | ci ~294 (no sweep imports overheat; assets still re-encodes), visual skipped. **Wall ~4 m 55 s, ~6 runner-min** |
| #1073 | `CutList.md` only | ci 892 (ci:fast 280, sweeps 548, build 43), visual skipped. **Wall 14 m 52 s** | ci: npm ci + format and lint, ~90. **Wall ~1 m 30 s** |
| #1109 | battle hulls: `src/render/battle/hulls.ts` + 2 tests | ci 707 (ci:fast 219, sweeps 447, build 28) + visual 221–280. **Wall 11 m 47 s** | ci ~260 (no sweep imports render/battle), visual runs (it should). **Wall ~4 m 40 s** |
| #1079 | Japanese road surfaces: city layout, shots | ci 997 (sweeps 578) + visual. **Wall 16 m 37 s** | unchanged: layout reaches every sweep and the shots. **Wall 16 m 37 s** |

Over the last 60 merged PRs:

| Measure | Count |
|---|---|
| visual skipped now that ran before | 2 (#1100, #1106: both audio) |
| docs-only PRs (format and lint only) | 4 (#1042, #1063, #1070, #1073) |
| PRs that run no sweep | 15 |
| PRs that still run every sweep | 35 |
| mean share of sweep time a PR runs | 0.60 (was 1.00) |

**The hub problem (proposed).** 138 game files are reached by 40 or more of the
52 sweeps, and `src/core/run.ts`, `world/contact.ts` and `city/pick.ts` by all
of them. So most city PRs still run every sweep. Narrowing that means cutting
what the sweeps import, for example a sweep importing `levels.ts` without
pulling in `run.ts`. That is a refactor of the game's own modules and is not
done here.

## 2. Cost: the 25 slowest test files

Seconds, summed in-file, local 4 cores, under a full parallel run.

| s | File | Guards |
|---|---|---|
| 186 | `core/world/placement.sweep` | every placer keeps its rules on 6 seeds; furniture alone is 152 s (#675) |
| 160 | `core/city/glassFrames.sweep` | no gap between glass and frame, every building |
| 87 | `core/city/stairwell.sweep` | rails at every floor's stair hole (512 cases) |
| 60 | `core/city/tunnel.sweep` | the first 200 seeds each have a tunnel |
| 54 | `render/city/seams.sweep` | slanted-roof welds, city 7 (#745) |
| 41 | `core/city/aprons.sweep` | no car on a ramp or stair entry |
| 40 | `core/city/hull.sweep` | the hull stays sound, with and without the avenue |
| 35 | `core/city/skyBattle.sweep` | sky battle per city |
| 33 | `core/city/solids.sweep` | every prop kind's drawn volume is solid |
| 31 | `core/city/acUnits.sweep` | AC units under the frame-cost lines (#318) |
| 28 | `core/onfoot/flights.sweep` | every outdoor and indoor flight |
| 27 | `core/city/floor.sweep` | the Veritech at the street, 60 cases |
| 25 | `core/city/trams.run.sweep` | the walked tram, every station both ways (#1016) |
| 24 | `core/city/office.sweep` | office aisles and triangle budget |
| 24 | `core/depot/bunker.sweep` | bunkers per city (#1074) |
| 23 | `core/cassette/shopRoofs.sweep` | no billboard building slants, 60 cities |
| 22 | `core/city/roadMarks.sweep` | every road mark on every street kind |
| 20 | `core/city/ways.sweep` | the walk grid stays sound |
| 19 | `core/mind/dither.sweep` | foe hunting, per city |
| 18 | `core/city/grass.sweep` | footsteps on and off grass |
| 18 | `core/beacon/hatch.sweep` | the beacon pick is clear of its marks |
| 18 | `core/cassette/sites.sweep` | both shops found by their signs |
| 17 | `core/spare/runway.sweep` | the runway per seed |
| 16 | `core/city/glassFloor.sweep` | glass floors per seed |
| 15 | `render/city/depot.test` | depots never make a city heavier (**ci:fast**, now 2 cities; see 4) |

The slowest ci:fast files after that: `core/guide/entry.test` 13 s,
`core/city/protoculture.test` 11 s, `render/scene.test` 10 s,
`render/city/biome.test` 10 s, `core/city/hold.test` 9 s,
`render/city/footStage.test` 9 s, `core/city/lifts.test` 8 s.

## 3. Dead weight

| Looked for | Found | Done |
|---|---|---|
| tests for removed features | none: every deleted `EXPERIMENTS` word since 2026-11-25 (avenue, ceilingdust, hulledge, interiors, learned, muffle, repair, shiphits, skybattle, tactics, trees, tunnel, …) still has code behind it as a URL kill switch, and its tests guard that switch | kept |
| skipped or todo tests | none | — |
| tests that only pin a constant | 3 whole tests: `DEFAULT_BATTLE` is `'c'` (David's battle verdict), `DAVID_ID` (the verdict lock's security), `BATCH_MINUTES` is 15 (the deploy-batching issue asked for 15). Each guards something David asked for | kept, **proposed** below |
| pins inside behaviour tests | e.g. `GUN.roundsPerMinute` 1200 (canon, #220), `AIM_CONE` 1 / 0.35 (#768), `CASSETTE.insertMs` 687, `PANE_LOOK.room` 0.16 (#217), `CASSETTE_LOOK.boombox` 0.5 (#748) | kept: each records a value an issue asked for |
| near-duplicates | each sweep re-runs its fast test's sample (e.g. placement seed 3), by design (#472); no other true duplicates found | kept |

## 4. Wrong tier, and flaky

| Test | Problem | Done |
|---|---|---|
| `core/city/trams.run.sweep` | one test per track, a whole round each: ~13 s alone, past Vitest's 30 s under load (timed out twice this week) | **fixed**: each round split into its two halves (one from each end, ~5 s each), with a 120 s limit like the other sweeps |
| `render/city/depot.test` | 6 cities at ~2 s each in ci:fast | **moved**: the two heaviest (29, 11) stay; 2, 27, 0, 7 go to the new `depot.sweep.test.ts` through `depot.checks.ts` |
| `core/city/office.timing.sweep` (0.8 s) | cheap, but a timing test: kept out of the edit loop on purpose, because load skews it | kept |
| `core/world/contact.sweep` (1.0 s), `gone.sweep` (1.5 s), `dressing.sweep` (1.7 s), `protoculture.sweep` (2.5 s), `farDoors.sweep` (2.8 s) | cheap enough for ci:fast | **proposed**: leave them. With scoped sweeps, a sweep costs a PR nothing unless it reaches it; in ci:fast it costs every edit loop |

## 5. Proposed, for Tower

1. Split `placement.sweep` (186 s, one 152 s test) by placer or seed so #1116's shards can balance it. It is the long pole of any sweep shard.
2. `glassFrames.sweep`, `tunnel.sweep` and `aprons.sweep` are each one 40–60 s test. Split them per building range or seed band, for sharding and for clearer failures.
3. ci:fast: run `vitest related` on a PR, as the sweeps now do, for the ~495 fast files. Saves little on city PRs (the hub problem above) and loses the "every test on every PR" floor, so not done.
4. The constant-only tests (`DEFAULT_BATTLE`, `DAVID_ID`, `BATCH_MINUTES`) and the issue-value pins: keep while their issues stand. Delete one only when its value is decided again.
5. `core/guide/entry.test` (13 s, 12 behaviour tests at 1–2 s each) and `protoculture.test`'s "same spots as checking everything" (4 buildings, 6 s for one): candidates for moving half their cases to a sweep.
6. Cut what the sweeps import (the hub problem) so a city PR runs fewer than all 52.
