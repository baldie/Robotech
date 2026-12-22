# 0016 — The Experimental toggles of 2026-12-08, decided

**Date:** 2026-12-09
**Status:** Decided by David, said directly to Tower. Applied in the PR titled
"Experimental: make Battloid, Follow the intruder in, Impact frames, City levels
standard; remove Stray salvo (David, 2026-12-09)".

## The call

> "I want to keep all of them, except for the stray salvo early on - we can
> remove #262. and lets keep #217 until we have the ability to exit the
> veritech in the city and walk around properly"

## What it settles

| Toggle | Issue | Now |
|---|---|---|
| Battloid mode | [#219](https://github.com/baldie/Robotech/issues/219) | Standard. Wherever Guardian is, a hold of E, the pad's Y or the Transform button stands it up into Battloid, and phones show the Battloid button (#324). `GuardianTuning.battloid` is required; the city loads the `battloid` hero variant. |
| Follow the intruder in | [#226](https://github.com/baldie/Robotech/issues/226) | Standard. Every run that arrives has the intruder lead it through the ceiling and down the city, with its wake. |
| Impact frames | [#263](https://github.com/baldie/Robotech/issues/263) | Standard. A hard hit or a kill freezes the frame for an instant and flashes the ink frame. |
| City levels | [#297](https://github.com/baldie/Robotech/issues/297) | Standard. `macrossCity(seed)` always builds the terraces, cuts, bridges and tram. The frame budget is held with them on only. |
| Light transforming fighter | [#258](https://github.com/baldie/Robotech/issues/258) | Kept as it ships: a low-power device loads `battloid-lite` on its own. The force-lite switch and `?herolite=` are gone (Tower's call, stated to David). |
| Stray salvo | [#262](https://github.com/baldie/Robotech/issues/262) | Removed: its code, tests, sound and switch (CutList). |
| Inside a building | [#217](https://github.com/baldie/Robotech/issues/217) | Kept as a toggle, unchanged, until the pilot can leave the Veritech in the city and walk round. |

- **No URL words left** for the promoted features: `?battloid=`, `?scent=`,
  `?impact=`, `?levels=`, `?herolite=` and `?stray=` are read by nothing. No CI
  or capture used them, so no kill switch was kept.
- **Stored picks** for the removed toggles in `robotech.experiments` are
  ignored, as `loadExperiments` keeps only what the registry offers (a test
  pins it).
- **Assets kept:** the `guardian` and `guardian-lite` hero variants still
  build, though the game now loads only `battloid` and `battloid-lite`.
  Dropping them is a pipeline change for its own card.
