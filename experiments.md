# Mach experiments

## Tried-and-settled index

| Hypothesis | Attempts | State | Last entry |
| --- | --- | --- | --- |
| Perf trend ms alarm is runner noise, not regressions → post ms rises only when they persist (#1994) | 0 (tooling, replayed on history only) | open | E1 |
| GL ReadPixels stall in perf:city logs is a play-time hitch | 0 | closed: it is Babylon's one-time engine-init caps probe | E1 |
| #1949's +12 draws / +12 active meshes on route v1 is a culling leak | 0 | closed: two more hangars' street decks and lamps, intended; halls hide until the eye is below | E1 |
| City `avenue` pose's 7 target draws (vs 74) means the canopy pass is culled there | 0 | closed: sampling artifact, the every-other-frame pass fell on 1 of 3 sampled frames (#2039) | E2 |
| The fighter's geometry is redrawn ~2.5×/frame in the city (camera, sun CSM 151 k tris every frame, canopy 145 k every other frame) and is the largest target cost | 0 | closed on PC (sun CSM costs ~0.3–0.6 ms CPU / 0–0.3 ms GPU on RTX 4070 SUPER); open on phone (`spare` draws 14 / 302 k tris on CSM) | E3 |
| `AcUnits.count` scans all city AC units inside `InstanceSet.updateFixed` → cache in O(1) via `Attachments.version` | 1 | kept (PR #2137, #2136) | E3 |
| `nextGear` scans all `sim.solid` boxes via `floorBelow` every 60 Hz step → use `floorIndex` | 1 | kept (PR #2193, #2138; `--phone` `street --live` `step` `11.4→9.0 ms`, `-21%`) | E5 |
| `kitFrame.instanceMatrix` allocates 16-element arrays per instance in `updateFixed` | 1 | kept (PR #2194, #2139) | E5 |
| Remote Veritechs (`?mpghosts=7`) draw unmerged parts in `sun_CSMShadowMap` (`~1,215` draws/frame) → multi-craft `CasterStandIn` (`addStandIn` + `swapStandIns`) | 1 | kept (PR #2173, #2171) | E4 |
| `shadowRig.ts` draws `29–49` unmerged Veritech parts per `City shadow` cascade and skips `inSquare` cascade-square culling → merged `CityCraftCaster` stand-in + `inSquare` cull | 1 | kept (PR #2210, #2207) | E5 |
| `reliefView.ts` calls `set.replace(nearby(at))` + unfiltered `set.updateFixed(at)` every frame while any building rumbles/sinks (`9.6%` CPU) → `updateFixed(gathered, movingItems)` | 0 | open (#2208) | E5 |

## Experiments

### E1 — First run: cloud reference, no change tested

- **Status:** no-change
- **Commit:** bfad7375 · **PR:** none
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader Vulkan, 4 cores); budget on emulated Fast 3G + 4x CPU
- **Scenario:** `perf:city` all 17 poses, seed 5, hold, 2 s × 3 reps; `perf` route v1, 600 frames, ghosts 0, 1 rep; `budget` cold load
- **Prior attempts:** never tried (first Mach run)
- **Hypothesis:** none. This run sets the reference and triages the open suspects (15 trend comments on #1454, a count step on main, GL stall warnings).
- **Rejection criterion:** n/a
- **Before / after:** reference only. See `snapshots.jsonl` (run mach-20261217T2240Z) and `reference.json`. Route: draws 312, meshes 174, p50 598 ms, p95 790 ms (SwiftShader). City: 159–233 draws, 0.73–0.88 M triangles per pose; the canopy's fighter-only pass is 67–68 draws / ~296 k triangles every other frame in every pose but `avenue` (7 target draws there). Budget: flyable 65.2 s, 8.82 MB, within budget.
- **Wider suite:** n/a
- **Visual evidence:** none (no change)
- **Outcome:** 
  - **Trend comments:** all 15 are runner noise. The p95 spans 2.4–6.2 s over 96 runs while counts stay flat; the rule is a ticket, #1994.
  - **Count step:** draws 299→312 at f9ce41a, from #1949 (more hangars), intended.
  - **ReadPixels:** Babylon's boot caps probe.
  - **Phone target:** unverifiable; filed #1993 for an on-device capture.
- **Rollback:** n/a
- **Next action:** 
  - Check whether the `avenue` pose's 7 target draws, against 74 everywhere else, means the canopy pass is culled there or that the fighter is out of view.
  - Look at the fighter's ~296 k triangles in its own refraction pass, every other frame. It is the largest single target cost on cloud; measure it with `--query canopy=` against a GPU before any change.
  - Rotate one less-tested scenario (combat with several foes and missiles, playbook §4) with `perf --phone --json`.

### E2: what the city's target passes draw (diagnosis, no change)

- **Status:** no-change
- **Commit:** a7f4c58b · **PR:** none · **Ticket:** #2039 (probe misattribution)
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader Vulkan)
- **Scenario:** `perf:city` poses street, avenue, towers, seed 5, hold, 2 s × 3; plus a one-off page script counting WebGL draws and triangles per framebuffer (`drawElements*` wrapped by an init script, frames cut by `__robotechPerf.listen`), street with and without `?shadows=off`
- **Prior attempts:** never tried (E1 next action)
- **Hypothesis:** E1's "canopy pass 67–68 draws / ~296 k tris" and avenue's 7 target draws. Which pass is which?
- **Rejection criterion:** n/a (diagnosis)
- **Before / after:** street, per frame: camera 147–149 draws / ~546 k tris; sun CSM 2048² 7 draws / 151,253 tris **every frame** (the craft's caster stand-in; gone with `?shadows=off`); canopy 256² 67 draws / 145,205 tris every other frame. Avenue: the same two passes. E1's 296 k was CSM + canopy summed; the canopy alone is 145 k.
- **Outcome:**
  - Avenue's 7 was the median picking frames without the alternate-frame canopy pass. The pass is not culled there.
  - `perf:city` names the CSM's draws as 0. Filed #2039 (tooling).
  - Fighter geometry ≈ 145–151 k tris drawn ~2.5×/frame: about 220 k of the ~840 k tris per frame in the city are repeat fighter draws. The stand-in already merges draws (#795, exactness first); the remaining lever is triangle count. Candidate (untested): a decimated caster for the CSM and/or a decimated fighter for the 256 px canopy target. Both alter pixels slightly → perf:same + Lark/Scout before building, and only if a real GPU shows the passes matter.
  - Trend: #1994's 3-in-a-row rule holds. 3965715 and a12cada flagged and stayed silent; the one comment since (3918e56) predates the rule. Runner speed is bimodal (p50 ~1950 vs ~2800 ms) with counts flat.
  - Active meshes 174→175 in 3918e56..5c6ca4f (#1789 / #1979 / #1994 merges): +1, noted, not chased.
- **Rollback:** n/a
- **Next action:**
  - Real-GPU ms for `?shadows=off` and `?canopy=` deltas at street and spare (David's PC via a Tower slot, or the #1993 frame capture on the phone).
  - The less-tested scenario rotation (combat with several foes and missiles, `perf --phone --json`) is still owed.

### E3 — Real-GPU PC baseline, live street CPU profile & AcUnits.count O(1) cache

- **Status:** kept
- **Commit:** `1e88624f` (baseline) → `90ff0587` · **PR:** #2137 (closes #2136)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city` all 17 held poses; `?shadows=off` on `street,spare`; `street --live` (5 reps × 3 s); `perf:city --phone` (`street,canyon,alley,spare` held + `street --live`); `budget`; 4 s steady-state CDP CPU profile on `street --live`
- **Prior attempts:** never tried
- **Hypothesis:** `acUnitView.ts`'s `InstanceSet` poser reads `AcUnits.count` (`src/core/city/acUnits.ts:447`) for every unit in gather reach during `updateFixed(eye)`. `AcUnits.count` iterated all `this.units` in the city (`208.7 ms` / `4.5%` CPU in 4 s `street --live` profile), causing frame spikes when `eye` crosses `GATHER_SLACK` (20 m). Caching `AcUnits.count` in O(1) via `Attachments.version` + `fallsVersion` should cut `street --live` `p95` frame spikes.
- **Rejection criterion:** No improvement in `street --live` `p95` beyond rep-to-rep spread, or any test / `perf:same` regression.
- **Before / after (`street --live`, 5 reps × 3 s, RTX 4070 SUPER):**
  - Before (`1e88624f`): `p50` `11.3 ms` (`7.4–13.4`), `p95` `25.8 ms` (city-interior reps 1–3: `25.8`, `29.3`, `27.4 ms`; edge reps 4–5: `18.8`, `14.8 ms`), `step` `3.1 ms`, `render` `8.9 ms`, `gpu` `5.0 ms`, `heap` `156.9 MB`.
  - After (`90ff0587`): `p50` `11.7 ms` (`7.8–13.6`), `p95` `22.1 ms` (city-interior reps 1–3: `22.6`, `23.5`, `22.1 ms`; edge reps 4–5: `16.7`, `14.9 ms`), `step` `3.2 ms`, `render` `8.5 ms`, `gpu` `5.9 ms`, `heap` `136.1 MB`. City-interior `p95` dropped `3.2–5.8 ms` across every rep with zero overlap; `AcUnits.count` dropped from `208.7 ms` (`4.5%`) to `0 ms` in the 4 s CDP profile.
- **Wider suite:**
  - `david-pc` held (all 17 poses, `1e88624f`): `200.0–312.5 FPS` (`p50 3.2–5.0 ms`, `p95 4.1–6.0 ms`, `gpu 1.0–1.6 ms`); `#2051` confirmed (`avenue` `sun_CSMShadowMap 7.0`, `opaqueSceneTexture 33.5` on `346/692` frames).
  - `?shadows=off` (`1e88624f`, 5 reps): `street` `p50 3.9→3.5 ms`, `render 3.1→2.8 ms`, `gpu 1.2→1.2 ms`; `spare` `p50 5.0→4.2 ms`, `render 3.8→3.2 ms`, `gpu 1.6→1.3 ms`.
  - `--phone` (`1e88624f`, Pixel 7 + 4x CPU): held `street` `p50 23.5 ms` (`p95 30.7`, `step 3.9`, `render 18.6`); `live` `street` `p50 39.6 ms` (`p95 67.5`, `step 13.4`, `render 22.9`).
  - `budget` (`1e88624f`): `70.9 s`, `8.99 MB`, `269` reqs (within `72.5 s`, `9.65 MB`, up from `65.2 s` / `8.82 MB` at E1).
- **Visual evidence:** `perf:same` (`spare`, `street`): `spare` `7417 px` vs noise `7760 px` (`same`); `street` `3491 px` vs noise `10402 px` (`same`).
- **Outcome:** Kept (PR #2137). Also filed #2138 (`nextGear` `floorBelow` linear scan over `sim.solid`, `5.3%` CPU) and #2139 (`kitFrame.instanceMatrix` array allocs, `4.4%` CPU).
- **Rollback:** revert PR #2137.
- **Next action:**
  - Review PR #2137 once CI/visual pass.
  - Benchmark/fix #2138 (`nextGear` -> `floorIndex`) and #2139 (`kitFrame.instanceMatrix` zero-alloc) to pull `street --live` `p95` under `13.33 ms` on PC and reduce phone CPU.
  - Investigate `City shadow 0/1` redrawing every frame during flight (`~120` draws/frame on PC) and rotate to combat/missiles scenario.

### E4 — Playbook §4 combat & multiplayer rotation + remote Veritech `CasterStandIn`

- **Status:** kept
- **Commit:** `f20e6b74` (baseline) → `13cc31e5` · **PR:** #2173 (closes #2171)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped, quiet hardware `local 1 of 2`) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city --poses street --live --query mpghosts=7` (5 reps × 3 s) on `david-pc` and `--phone`; wider suite: `street --live` (0 ghosts) on `david-pc` and `--phone`, plus `chase --live --query wave=3` (combat rotation, 5 reps × 3 s) on `david-pc`
- **Prior attempts:** never tried (E2/E3 only measured single-player local fighter CSM cost)
- **Hypothesis:** `lighting.standIn` (`src/render/lighting/index.ts:168`) only held a single `CasterStandIn` slot for the local player's craft, so `castingCopy` (`src/render/mp/remoteCraft.ts:166`) drew all ~160 unmerged opaque parts of every remote Veritech into `sun_CSMShadowMap` (`1,153–1,245` CSM draws/frame on PC, `658–822.5` on `--phone`), pushing 8-player multiplayer (`?mpghosts=7`) on David's PC to `12.1 ms p50 / 19.2 ms p95` (`1,887` total draws/frame, failing 60 FPS `16.67 ms`). Generalizing `Lighting` to a `Set<CasterStandIn>` (`addStandIn` + `swapStandIns`, built once per frame across sampled cascades) and wiring `game.standIn` through `startMpTabs` -> `castingCopy` should cut `sun_CSMShadowMap` draws by >85% and pull David's PC `mpghosts=7` `p95` under `16.67 ms`.
- **Rejection criterion:** `sun_CSMShadowMap` draws do not drop as predicted, `david-pc` / `--phone` frame-time improvement does not exceed rep-to-rep spread, or any unit test / `perf:same` regression occurs.
- **Before / after (`street --live --query mpghosts=7`, 5 reps × 3 s):**
  - **`david-pc` (`RTX 4070 SUPER`, `1920x1080`):**
    - Before (`f20e6b74`): `p50` `12.1 ms` (`82.6 FPS`), `p95` **`19.2 ms`**, `step` `2.3 ms`, `render` `9.8 ms` (`targets` `1.8 ms`), `gpu` `7.9 ms`, total draws `1,887` (`930–1,952`), `sun_CSMShadowMap` **`1,153.0–1,244.5`** draws/frame (interior) / `658.0–875.7` (edge), heap `168.9 MB`.
    - After (`13cc31e5`): `p50` **`9.9 ms`** (`101.0 FPS`), `p95` **`15.3 ms`**, `step` `2.1 ms`, `render` **`7.8 ms`** (`targets` **`0.6 ms`**), `gpu` **`4.5 ms`**, total draws **`685`** (`330–751`), `sun_CSMShadowMap` **`98.1–106.5`** draws/frame (interior) / **`56.0–91.4`** (edge), heap `167.8 MB`. Cut `1,111–1,138` CSM draws/frame (`-91.5%`), `-43%` GPU time, and brought `p95` under `16.67 ms` (`15.3 ms`).
  - **`--phone` (Pixel 7 + 4x CPU):**
    - Before (`f20e6b74`): `p50` `79.4 ms` (`12.6 FPS`), `p95` `190.4 ms`, `step` `20.9 ms`, `render` `50.2 ms` (`targets` `8.5 ms`), `gpu` `29.5 ms`, total draws `972` (`817–1,036`), `sun_CSMShadowMap` `658.0–822.5` draws/frame.
    - After (`13cc31e5`): `p50` **`72.3 ms`** (`13.8 FPS`), `p95` `186.4 ms`, `step` `20.5 ms`, `render` **`44.8 ms`** (`targets` **`3.0 ms`**), `gpu` **`19.0 ms`**, total draws **`369`** (`216–439`), `sun_CSMShadowMap` **`54.3–66.2`** draws/frame (`-91.5%` to `-92.0%`, `-603` draws/frame, `-5.4 ms` render CPU, `-10.5 ms` GPU).
- **Wider suite:**
  - `david-pc` single-player `street --live` (quiet hardware, 5 reps): before (`f20e6b74`) `p50 5.5 ms` (`4.8–5.9`), `p95 10.0 ms` (`6.3–11.3`), `step 1.2`, `render 4.1`, `gpu 2.0`, `CSM 7.0`; after (`13cc31e5`) `p50 5.2 ms`, `p95 9.3 ms`, `step 1.2`, `render 4.0`, `gpu 1.9`, `CSM 7.0` — holds `<= 13.33 ms` target cleanly (confirming E3's `11.7/22.1 ms` was competing local builder CPU load).
  - `david-pc` combat rotation `chase --live --query wave=3` (5 reps): `p50 3.7 ms` (`270.3 FPS`), `p95 4.9 ms`, `step 0.7`, `render 2.9`, `gpu 1.2`, `draws 191` (`191–273`), `sun_CSMShadowMap 14.0–28.0` draws/frame (`205k–410k` tris/frame) — holds `<= 13.33 ms`.
  - `--phone` single-player `street --live` (5 reps): `p50 34.8 ms` (`28.7 FPS`), `p95 67.9 ms`, `step 11.4`, `render 25.4`, `gpu 5.9`.
- **Visual evidence:** `perf:same` (`f20e6b74` vs `13cc31e5`): `spare` `8,405 px` vs `8,685 px` noise (`same`); `street` `5,065 px` vs `5,506 px` noise (`same`); `street&mpghosts=7` `7,864 px` vs `13,067 px` noise (`same`).
- **Outcome:** Kept (PR #2173, closes #2171). Note: camera-pass draws for remote Veritechs (`+187–205` draws across 7 remote craft) remain unmerged because remote craft apply per-seat `renderOverlay` / `overlayColor` tints (`remoteCraft.ts:66`), which `createCraftSnapshot` does not yet preserve.
- **Rollback:** revert PR #2173.
- **Next action:**
  - Verify PR #2173 lands cleanly; test overlay-preserving `createCraftSnapshot` for remote Veritechs (`~200` camera draws -> `~30` in `mpghosts=7`) to push PC 8-player `p95` from `15.3 ms` under `13.33 ms`.
  - Tackle #2138 (`heightAbove` -> `FloorIndex`) and #2139 (`kitFrame.instanceMatrix` zero-alloc) to cut `--phone` `step` (`11.4 ms`) and `render` (`25.4 ms`) CPU, and rotate to simultaneous building destruction / mode transitions (playbook §4).

### E5 — Playbook §4 simultaneous destruction/strike/on-foot rotation + merged `City shadow` Veritech stand-in & square cull

- **Status:** kept
- **Commit:** `d930719b` (baseline) → `142a326a` · **PR:** #2210 (closes #2207)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped, `local 1 of 2`) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city --poses chase --live --settle 4 --reps 5 --seconds 3 --query "beaconpose=strike&beaconfire=4500&shotfoes=10&shotruin=near:falling&shotwrecks=6"` (Playbook §4 simultaneous Destroid strike volley, collapsing building, 10 battle pods, 6 car wrecks, parked Guardian, rooftop pilot on foot); wider suite: `street --live` on `david-pc` and `--phone`, all 17 held poses on `david-pc`, and `budget`
- **Prior attempts:** never tried (`E3` noted `City shadow 0/1` redrawing every frame during flight; `E2/E4` only merged `sun_CSMShadowMap` stand-ins)
- **Hypothesis:** `craftCasters()` (`src/render/city/shadowRig.ts:260`) pushed `29–49` individual unmerged `Object_*` Veritech parts (`15–19` on lowPower) directly into `City shadow 0` (and `City shadow 1` when `playerFocus(scene)` is active on foot: `98` draws/frame across the 2 cascades!) all sharing the position-only `hullMaterial`, and skipped `inSquare` cascade-square culling (`:330`). On `chase --live` (`strike + collapse + 10 pods`), `david-pc` missed 60 FPS at `p95` (`10.8 ms p50 / 17.7 ms p95`, `519` draws/frame; `?cityshadows=off` isolated City shadows at `+4.2 ms p50 / +5.7 ms p95`). Baking a position-only merged `City shadow craft stand-in` while the craft's pose holds under `fighter` (with live-parts fallback during active transformations/gear movement) and culling craft casters via `inSquare` per cascade should cut `48–97` shadow draws/frame and bring `david-pc` `p95` under `16.67 ms`.
- **Rejection criterion:** `City shadow` draw counts do not drop as predicted, `david-pc` / `--phone` frame-time improvement does not exceed rep-to-rep spread, or any unit test / `perf:same` / `shadows` regression occurs.
- **Before / after (`chase --live --query "beaconpose=strike&beaconfire=4500&shotfoes=10&shotruin=near:falling&shotwrecks=6"`, 5 reps × 3 s):**
  - **`david-pc` (`RTX 4070 SUPER`, `1920x1080`):**
    - Before (`d930719b`): `p50` `10.8 ms` (`8.8–13.2`, `92.6 FPS`), `p95` **`17.7 ms`** (`16.1–18.3`, 4/5 reps `> 16.67 ms`), `step` `4.0 ms`, `render` `7.7 ms`, `gpu` `5.1 ms` (`3.88–5.26`), total draws `519` (`camera 254`, `targets 265`: `City shadow 0` **`113.0`**, `City shadow 1` **`125.0`**, `City shadow pilot` `1.0`, `sun_CSMShadowMap` `26.0`), heap `150.1 MB`.
    - After (`142a326a`): `p50` **`7.9 ms`** (`7.6–11.0`, `126.6 FPS`, **`-26.9%`**), `p95` **`13.8 ms`** (`13.4–16.7`, steady reps 2–5 `13.4–14.7`, **`-22.0%`**, zero overlap on reps 2–5), `step` `3.2 ms`, `render` **`5.6 ms`** (**`-27.3%`**), `gpu` **`3.0 ms`** (`2.89–3.44`, **`-41.2%`**, zero overlap across all 5 reps), total draws **`424`** (**`-96` draws/frame**, `City shadow 0` **`65.0`**, `City shadow 1` **`77.0`**, `-40.3%` City shadow draws), heap `150.8 MB`.
  - **`--phone` (`Pixel 7 + 4x CPU`):**
    - Before (`d930719b`): `p50` `108.2 ms` (`9.2 FPS`), `p95` `191.4 ms`, `step` `15.1 ms`, `render` `49.6 ms` (`targets 3.9 ms`), `gpu` `8.8 ms`, `City shadow 0` `58.0` draws/frame.
    - After (`142a326a`): `p50` **`42.2 ms`** (`23.7 FPS`, **`-61.0%`**, `+157%` FPS), `p95` **`68.5 ms`** (**`-64.2%`**), `step` `11.6 ms`, `render` **`28.1 ms`** (`targets 2.2 ms`, **`-43.3%`**), `gpu` **`6.8 ms`** (`-22.7%`), `City shadow 0` **`40.0`** draws/frame (`-18` draws/frame, `-31.0%`).
- **Wider suite:**
  - Confirmed #2173, #2193 (#2138 `floorIndex`), and #2194 (#2139 `kitFrame` zero-alloc) landed on `main`: `--phone` `street --live` `step` dropped **`21%` (`11.4 → 9.0 ms`)** and `p95` dropped `67.9 → 63.1 ms`; `budget` holds at **`66.9 s`, `8.90 MB`, `256` requests** (within `72.5 s` / `9.65 MB`).
  - `david-pc` `street --live` (`5 reps × 3 s`): `City shadow 0` draws dropped across every rep from `39.1–66.0` to **`10.7–36.5` draws/frame** (`-28.4` to `-29.5` draws/frame, `-45%` to `-73%`).
  - `--phone` `street --live` (`5 reps × 3 s`): `City shadow 0` draws dropped across every rep from `21.1–39.9` to **`9.9–28.0` draws/frame** (`-11` to `-14` draws/frame).
- **Visual evidence:** `perf:same` (`d930719b` vs `142a326a`): `spare` `10,784 px` vs `11,098 px` noise (`same`); `street` `12,569 px` vs `20,305 px` noise (`same`); `chase&beaconpose=strike&shotfoes=10` `0` shadow pixel changes (`355 px` on real-clock blinking red beacon LED only). `npm run shadows`: `0 uncast` across all 6 shot moments.
- **Outcome:** Kept (PR #2210, closes #2207; all 10 `ci` + `visual` check-runs green on `142a326a`, eligible for `merge-sweep` without extra review gate per `#2154`). Also isolated and filed #2208 (`reliefView.ts` rebuilding `nearby` placements + unfiltered `updateFixed` every frame for 7.5 s while any building rumbles/sinks, `467.5 ms` / `9.6%` CPU in 4 s CDP profile, explaining rep 1's remaining `16.7 ms p95` collapse peak).
- **Rollback:** revert PR #2210 (`git revert 142a326a`).
- **Next action:**
  - Post daily runtime status handoff on #1454 on the first run after 07:00 UTC.
  - Verify PR #2210 lands cleanly; tackle #2208 (`reliefView.ts` moving-only `updateFixed` without per-frame `set.replace(nearby)`) to pull rep-1 peak building-collapse `p95` (`16.7 ms`) under `13.33 ms` on `david-pc` and cut `--phone` collapse CPU.
  - Rotate to active Fighter↔Guardian↔Battloid transformation frames & sustained 10-minute play (memory growth / GC stalls, playbook §4).
