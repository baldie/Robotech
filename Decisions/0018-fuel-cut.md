# 0018 — Fuel is cut

**Date:** 2026-12-12
**Status:** Decided by David on [#1135](https://github.com/baldie/Robotech/issues/1135).
It reverses the fuel half of [#442](https://github.com/baldie/Robotech/issues/442)
and [#443](https://github.com/baldie/Robotech/issues/443), which David had kept
as standard in [#619](https://github.com/baldie/Robotech/issues/619).

## The call

> "lets remove the fuel mechanism from the game, so no guage, no fuel pickups, etc"

## What it settles

- **No fuel meter.** Fighter flies and burns its afterburner without limit, as
  Guardian and Battloid always moved. Nothing drops the fighter into Guardian
  for want of fuel, and nothing keeps it on its legs.
- **No fuel gauge.** The HUD's meters are missiles, shield and the gun pod. No
  file under `src/ui` says "fuel" (`src/ui/noFuel.test.ts` holds it).
- **No fuel crates.** A run lays out 24 supplies as before: fuel's nine went
  to missile crates (7 → 12) and shield packs (6 → 10); the dumbfire stays
  rare at two. The fuel crate's model is no longer baked or shipped; its
  source stays in `assets/private/`.
- **The spare** comes up with the gun pod charged and no missiles, as before,
  less the fuel.
- **Protoculture** still adds a tick to every bar that is left.
- **Untouched:** the Regult's and Glaug's booster time, an enemy's hover, not
  the player's machine. The walker's booster field is now called `hover`.

Reversing this is a decision of its own: the code is in git history before the
PR that closes #1135.
