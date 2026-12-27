/**
 * What the Invid bleed (#3236, ./bleed), as marks on the ground in the bullet
 * holes' own pool (gun/holes), so they cost nothing the holes did not: flat, inked
 * and neon green (render/holeView). They hold and fade as the holes do.
 *
 * A mark lies on the ground under it, never on a car or a wall: on paving it is kept
 * on its slab, and on a dune it lies along the slope.
 *
 * Taste call (taste:materials): every number a guess, not yet seen by David.
 */
import { castSurface, fitFace, type ScorchSurfaces } from '../exhaust/scorch';
import { golden, plastic, pushHole, type HolePool } from '../gun/holes';
import type { Vec3 } from '../math';
import type { Bled } from './bleed';

/** Half-sizes (m), and how far from under its middle each may fall. */
export const GOO = {
	/** `size` for the lightest hit, and `more` by the root of the health it took. */
	splash: { size: 0.6, more: 0.45, off: [0.5, 1.9] },
	drip: { size: 0.5, off: [0, 0.35] },
	pool: { size: 2.3, off: [0, 0] }
} as const;

/** The ground as drawn, at (x, z) (m): its top, and the open land's alone (0 where that is flat). */
export interface Ground {
	top(x: number, z: number): number;
	land(x: number, z: number): number;
}

/** How far either way the land's slope is felt for, m. */
const FEEL = 0.5;
/** Land steeper than this (its normal's y) is a heap's side: nothing lies on it. */
const STEEP = 0.75;

/** `at` moved off by its place in the pool's fixed sequence. */
function strewn(at: Vec3, [least, most]: readonly [number, number], k: number): Vec3 {
	const turn = golden(k * 5 + 1) * Math.PI * 2;
	const off = least + (most - least) * Math.sqrt(plastic(k));
	return { x: at.x + Math.cos(turn) * off, y: at.y, z: at.z + Math.sin(turn) * off };
}

/** The way up from the land at (x, z). */
function upFrom(ground: Ground, x: number, z: number): Vec3 {
	const dx = (ground.land(x - FEEL, z) - ground.land(x + FEEL, z)) / (2 * FEEL);
	const dz = (ground.land(x, z - FEEL) - ground.land(x, z + FEEL)) / (2 * FEEL);
	const l = Math.hypot(dx, 1, dz);
	return { x: dx / l, y: 1 / l, z: dz / l };
}

/** Lays all of `bled` at `now`, seconds on the holes' clock. Returns how many marks that was. */
export function layBleed(
	pool: HolePool,
	surfaces: ScorchSurfaces,
	ground: Ground,
	bled: readonly Bled[],
	now: number
): number {
	let n = 0;
	for (const { kind, at, lost = 0 } of bled) {
		const { off } = GOO[kind];
		const size =
			kind === 'splash' ? GOO.splash.size + GOO.splash.more * Math.sqrt(lost) : GOO[kind].size;
		let { x, z } = strewn(at, off, pool.laid + 1);
		let y = ground.top(x, z);
		let fits = size;
		let up: Vec3 = { x: 0, y: 1, z: 0 };
		if (ground.land(x, z) > 0) {
			up = upFrom(ground, x, z);
			if (up.y < STEEP) continue;
		} else {
			// On its slab, if it is on one: shrunk to fit and slid in from the edge, as a hole is.
			const hit = castSurface(surfaces, { x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }, 0.5);
			if (hit && hit.normal.y > 0.99) {
				const along = { x: 1, y: 0, z: 0 };
				const fit = fitFace({ hit, size, strength: 1, along, stretch: 1 });
				({ x, y, z } = fit.hit.point);
				fits = fit.size;
			}
		}
		pushHole(pool, { x, y, z, nx: up.x, ny: up.y, nz: up.z, size: fits, born: now, kind });
		n++;
	}
	return n;
}
