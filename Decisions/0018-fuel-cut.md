# 0018 — Fuel is cut

**Date:** 2026-12-12
**Status:** Decided by David on [#1135](https://github.com/baldie/Robotech/issues/1135).
It reverses the fuel half of [#442](https://github.com/baldie/Robotech/issues/442)
and [#443](https://github.com/baldie/Robotech/issues/443), which David had kept
as standard in [#619](https://github.com/baldie/Robotech/issues/619).
**Amended:** 2026-12-23 by David, for [#2734](https://github.com/baldie/Robotech/issues/2734): this cut covers the SDF-1 part of the game, not Earth. See below.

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

## Amendment, 2026-12-23: not a precedent for Earth

David, on a call with Scout, about this record and the close-call line in
constitution §6, both of which [#2734](https://github.com/baldie/Robotech/issues/2734)
(the Earth opening and town) ran into:

> "So for those contradictions, let's go ahead and clean those up, to remove the
> precedent, because the original thoughts came before we had planned on this
> Earth biome."

- **Still cut in the SDF-1 part of the game,** the space chase and Macross City:
  no fuel meter, gauge or crates. Everything above stands there.
- **Not a precedent on Earth.** There, protoculture can be fuel: David, on
  the same call, "in this one it's basically fuel". Don't cite this record
  against that. Which machines burn it, beyond the Cyclone, isn't settled.
- **The Cyclone runs dry in town** ([#2746](https://github.com/baldie/Robotech/issues/2746),
  settled on the same call; built in [#2897](https://github.com/baldie/Robotech/issues/2897)).
  Its tank has a bar on Earth, which reads Protoculture. Run dry, its rider is
  back on foot, and never out of the game for it: there is always more to find.
