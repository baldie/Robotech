# 0013 — Lighting baseline: sun with sky fill

**Date:** 2026-12-06
**Status:** Decided by David, A, on [#87](https://github.com/baldie/Robotech/issues/87). Built in [#77](https://github.com/baldie/Robotech/issues/77), PR #86.

## The call

The scene is lit with the following, all defined in `src/render/lighting/looks.ts`:

- a directional **sun** along `SUN_DIRECTION`, which is the single source of
  the light direction (the backdrop battle's crescents face it too);
- a cool **hemispheric fill** on the shadow side;
- a violet **rim light** from the far side of the battle;
- the painted sky as the reflection and ambient map;
- **cascaded shadows** at darkness 0.25;
- ACES tone mapping at contrast 1.1.

The other looks stay reachable for comparison: `?light=b` is the hard sun with
black shadows, and `?light=off` is the lighting from before #77.

Shadow cost depends on the device. Desktop gets 2048 px maps with 3
cascades, touch devices get 1024 px with 2, and WebGL 1 gets none.
`?shadows=off|low|high` overrides the device guess, because nobody has timed
shadows on a real phone yet.

## Why it shapes the project

This is the art-direction baseline for colour and lighting. Every later material,
model and effect is judged under it.

## Rejected

- **B, hard sun with black shadow.** It is more dramatic, but hulls in shadow vanish into the black of space.
- **C, today's lighting.** It was flat, with no direction or shadow.
