# 0017 — Five Experimental features kept as standard

**Date:** 2026-12-13
**Status:** Decided by David on 2026-12-12, recorded on
[#1082](https://github.com/baldie/Robotech/issues/1082). Applied in the PR
titled "Make five kept features standard (#1082)".

## The call

> "decision: lets keep the quake 3 on foot feel, keep the river city cars,
> keep the wave cut scenes, keep the targeting beacon, keep the new radar"

## What it settles

| Feature | Issue | Now |
|---|---|---|
| Quake III on-foot feel | [#1008](https://github.com/baldie/Robotech/issues/1008) | Standard, the only movement on foot. The Classic ease (`PILOT_CLASSIC`, `pickFootFeel`, `footTuning`, the `response` tuning) is gone; `?footfeel=` is read by nothing. |
| River City cars | [#1044](https://github.com/baldie/Robotech/issues/1044) | Standard, the only cars. The five old kits (`car1`, `car2`, `car3`, `car4`, `suv`) are out of the build, with their paint lookup, masses, budgets and credits, and #479's charred wreck that stayed (the tinter). A blown car always leaves scorch and rubble. `?cars=` is read by nothing. |
| Wave cutscenes | [#834](https://github.com/baldie/Robotech/issues/834) | On for everyone. `?raids=off` stays as a kill switch only. |
| Targeting beacon | [#927](https://github.com/baldie/Robotech/issues/927) | On for everyone, with the Destroid strike cutscene (#1030). `?beacon=off` stays as a kill switch only. |
| New (near) radar | [#690](https://github.com/baldie/Robotech/issues/690) | Standard, the only radar. The #654 radar (every building blipping, the tape blipping, the stereo marked only once the tape is carried) is gone; `?nearradar=` is read by nothing. |

- **Stored picks** for the five removed entries in `robotech.experiments` are
  ignored, as `loadExperiments` keeps only what the registry offers (a test
  pins it), so a player who had picked Classic, Old cars or Old radar boots
  into the kept standard.
- **Goldens:** the world golden (`core/world/golden.ts`) was taken with the
  old cars; its car lists are now read from `RIVER_CARS_1044`, pinned on #1044
  with the new cars. The lists without cars are unchanged.
- **Sources kept:** `assets/source/props/low_poly_car_3/` stays in the repo
  (the constitution keeps `assets/source/` David's), though nothing bakes it now.
