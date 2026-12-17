# Mach experiments

## Tried-and-settled index

| Hypothesis | Attempts | State | Last entry |
| --- | --- | --- | --- |
| Perf trend ms alarm is runner noise, not regressions → post ms rises only when they persist (#1994) | 0 (tooling, replayed on history only) | open | E1 |
| GL ReadPixels stall in perf:city logs is a play-time hitch | 0 | closed: it is Babylon's one-time engine-init caps probe | E1 |
| #1949's +12 draws / +12 active meshes on route v1 is a culling leak | 0 | closed: two more hangars' street decks and lamps, intended; halls hide until the eye is below | E1 |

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
