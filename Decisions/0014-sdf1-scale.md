# 0014 — The SDF-1 at 5× canon size

**Date:** 2026-12-06
**Status:** Decided by David, B, on [#96](https://github.com/baldie/Robotech/issues/96). Built in [#79](https://github.com/baldie/Robotech/issues/79), with the takeoff run of [#93](https://github.com/baldie/Robotech/issues/93).

## The call

The SDF-1 flies at **five times its canon size**: about 6,050 m standing
instead of 1,210 m. This is a recorded departure from canon (constitution §5).
`Canon.md` keeps 1,210 m as the canon fact and carries an "In this game" note.

## How it is built

- One constant, `SDF1_SCALE = 5` in `src/core/sdf1.ts`. The ship scales about
  the world origin, so the canon-size measurements (collision proxies, breach,
  hull box, Prometheus deck) stay the source figures and are scaled by
  `shipPoint` / `shipLength`. The ship's root goes to `SDF1_POSITION`
  (-1750, 0, 0), the free-flight spawn to (0, 0, -5750): the same view as
  before, five times farther.
- **The asset stays at canon size.** `tools/assets/config.ts` still normalises
  the SDF-1 to 1,210 m and `checkOutput` still checks it against `Canon.md`;
  `src/render/scene.ts` multiplies the loaded root's scaling by `SDF1_SCALE`.
  A runtime scale was chosen over changing `realWorldLength` because it keeps
  the pipeline's canon check honest, needs no asset rebuild, and makes the
  departure one number to reverse. Depth and Draco precision are the same
  either way (the 16-bit position grid scales with the model: about 5.5 cm at
  5×).
- Things that are the craft's or the intruder's size do not scale: the graze
  radius (7 m), the ride height on the deck, the intro camera's orbit, the
  intruder's hiding depth, the intruder's spawn offsets from the player and
  `MIN_SPAWN_DISTANCE`.
- Things that are the ship's size do: the hull pad and the intruder's run-in
  and flanking offsets around the hull, the shadow range (with the cascade
  split re-solved so the fighter's first cascade stays as tight as at canon
  size: `shadowSplits` in `src/render/lighting/looks.ts`), and the camera's
  near plane (0.5 m to 2.5 m), so depth precision on the hull, now five
  times farther off, is what it was at canon size.

## Consequences

- The chase to the breach is longer: the run-in alone is 2.5 km. Mission
  pacing (intruder speed, wait distance) has not been retuned.
- The proxies bound the canon-size meshes to within a few metres; at 5× that
  is up to about 25 m of air outside the hull in places. A craft can stop
  short of the visible hull, never inside it.
- The Veritech parks 350 m short of the Prometheus's bow (`?run=<metres>` to
  try others) for a takeoff run of about 6 s, after David's note that it
  started "right next to the edge".

## Rejected

- **A, keep 1,210 m and sell the scale with camera and haze cues.** The
  recommendation on #96; David chose B.
- **Scaling through `realWorldLength`.** Same result on screen, but the asset
  would no longer match `Canon.md` and its check would have to be relaxed.
