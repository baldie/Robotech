// Depth bias for anything drawn on a surface (#486): lane paint, sign
// lettering, posters, scorch, broken panes, glitter.
//
// A material's zOffset alone is the polygon offset's slope factor: it pulls a
// face forward by how steeply its depth runs across the pixel. A decal seen
// square on (a sign from in front of it, paint from straight above) has no
// slope, so zOffset gave it nothing there, and it fought its surface wherever
// its few centimetres of lift fell under a depth step. zOffsetUnits adds a
// constant: whole steps of the depth buffer, whatever its bits (24 on
// everything WebGL draws on in practice, 16 on the oldest phones), so the
// pull grows with distance exactly as the depth buffer coarsens.
import type { Material } from '@babylonjs/core/Materials/material';

/** Depth steps a decal is pulled toward the eye, square on: a few, for rounding between two meshes' corners. */
export const DECAL_STEPS = 4;

/** Puts `material` in front of the surface it lies on: the slope factor for a slant, `DECAL_STEPS` for square on. */
export function decalDepth(material: Material, slope = 2): void {
	material.zOffset = -slope;
	material.zOffsetUnits = -DECAL_STEPS;
}
