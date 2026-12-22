/**
 * The Destroid standing (#1648): its soles flat on level ground. The kit's
 * legs (kit `destroid`, tools/assets/kits.ts) keep the stance baked into the
 * model: legA's sole rolled 8° and pitched 2°, legB's pitched 4°, so a toe or
 * a heel hovers up to half a metre. Each leg here turns about its hip until
 * its sole lies level (the best a rigid turn does: the faceted sole is flat to
 * about 15 cm), then drops until its lowest point meets the ground; the body
 * drops by the two hips' mean, so it still rides on them (each within 0.3 m).
 *
 * Measured once from the committed kit, in its drawn frame (x mirrored, as
 * render/city/kitView draws it); render/city/destroidStance.test reads the kit
 * and holds these to it. Render only: core holds where a Destroid stands.
 */
import { Matrix } from '@babylonjs/core/Maths/math';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import { placementMatrix } from './kitFrame';

/** A part's own turn (roll about its z, then tip about its x, as a Placement's) and offset (m), in the kit's frame. */
export interface PartStance {
	readonly roll: number;
	readonly tip: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

export const DESTROID_STANCE: ReadonlyMap<ItemRef, PartStance> = new Map([
	['destroid/legA' as ItemRef, { roll: 0.13938, tip: 0.04405, x: 1.2251, y: -0.3215, z: -0.3724 }],
	['destroid/legB' as ItemRef, { roll: 0.01759, tip: 0.0598, x: 0.1529, y: -0.6736, z: -0.5291 }],
	['destroid/body' as ItemRef, { roll: 0, tip: 0, x: 0, y: -0.6705, z: 0 }]
]);

/** A Destroid's part standing at (x, y, z) facing `yaw`: its stance turned with it into the placement. */
export function standing(item: ItemRef, x: number, y: number, z: number, yaw: number): Placement {
	const s = DESTROID_STANCE.get(item);
	const base = { item, x, y, z, yaw, scale: 1, prop: -1 };
	if (!s) return base;
	const c = Math.cos(yaw),
		n = Math.sin(yaw);
	// Its own x is (c, 0, -n) in the world and its own z (n, 0, c), as kitFrame's matrix.
	return {
		...base,
		x: x + s.x * c + s.z * n,
		z: z - s.x * n + s.z * c,
		rise: s.y,
		...(s.roll ? { roll: s.roll } : {}),
		...(s.tip ? { tip: s.tip } : {})
	};
}

/** The part's stance as a matrix in its own frame (Babylon's row order), for a poser to apply first. */
export function stanceMatrix(item: ItemRef): Matrix {
	const s = DESTROID_STANCE.get(item);
	if (!s) return Matrix.Identity();
	const m = new Float32Array(16);
	placementMatrix(m, 0, {
		item,
		x: s.x,
		y: s.y,
		z: s.z,
		yaw: 0,
		scale: 1,
		prop: -1,
		roll: s.roll,
		tip: s.tip
	});
	return Matrix.FromArray(m);
}
