# 0015 — Guardian as a movement foundation

**Date:** 2026-12-08
**Status:** Decided by David, A, on [#251](https://github.com/baldie/Robotech/issues/251). Built in [#218](https://github.com/baldie/Robotech/issues/218) (PR #252); the Experimental switch removed in the PR that closes #218.

## The call

Guardian is a **stomping walker, as shipped**: heavy, footfall-driven, with the
fighter's transform as an air brake. David played it at the city's gravity of
9.81 m/s^2 and it stands. Guardian is always available in Macross City: E, the
pad's Y or the Transform button work whenever you are in the city. The city
itself stays behind its own Experimental toggle (#216).

## What it settles

- **Gravity** is the city's own, `G` in `src/core/arrival/debris.ts`, 9.81 m/s^2
  (a test pins `defaultGuardianTuning.gravity` to it).
- **Ground model:** feet on the city's collision proxies, steps up to 1.2 m,
  falls and lands with a thud, boost hovers on leg thrusters (`mode.ts`).
- **Controls:** one transform press, E / pad Y / the Transform button, either
  way (`src/core/input/bindings.ts`).
- **No switch:** per David's rule a toggle goes once its feature is decided, so
  "Guardian mode" is out of `EXPERIMENTS`. A stale stored value is ignored.
  `?guardian=off` stays as a debug kill switch; nothing else reads the URL word.
- **Space has no Guardian:** there is no ground (`pickGuardian` is city only).
  Guardian outside the city and after an arrival is a separate card (#302).
- **Loading:** its code and the `guardian` model variant load only in the city
  (`lazy.test.ts`), so the space run pays nothing.

## Still open

Low-power devices: there is no Guardian-specific gate today, only the city's
own. [#258](https://github.com/baldie/Robotech/issues/258) (a lighter Guardian)
decides it; Guardian is city-only, and the city is itself opt-in, so no phone
meets the heavier model unasked.

## Update, 2026-12-09

The open question above is settled: a low-power device loads the lite hero on
its own, and Battloid is standard, so the city loads `battloid` (or
`battloid-lite`) rather than `guardian`. See Decisions/0016.
