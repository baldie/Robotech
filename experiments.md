# Mach experiments

## Tried-and-settled index

| Hypothesis | Attempts | State | Last entry |
| --- | --- | --- | --- |
| Perf trend ms alarm is runner noise, not regressions → post ms rises only when they persist (#1994) | 0 (tooling, replayed on history only) | open | E1 |
| GL ReadPixels stall in perf:city logs is a play-time hitch | 0 | closed: it is Babylon's one-time engine-init caps probe | E1 |
| #1949's +12 draws / +12 active meshes on route v1 is a culling leak | 0 | closed: two more hangars' street decks and lamps, intended; halls hide until the eye is below | E1 |
| City `avenue` pose's 7 target draws (vs 74) means the canopy pass is culled there | 0 | closed: sampling artifact, the every-other-frame pass fell on 1 of 3 sampled frames (#2039) | E2 |
| The fighter's geometry is redrawn ~2.5×/frame in the city (camera, sun CSM 151 k tris every frame, canopy 145 k every other frame) and is the largest target cost | 0 | open: counts confirmed; needs real-GPU ms before any change | E2 |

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
