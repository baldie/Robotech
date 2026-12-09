import type { Vec3 } from '../math';

/**
 * Which throttle a nozzle answers to. `main` runs with the throttle, `boost`
 * lights only on boost, and `vernier` runs at a fraction of the main thrust.
 * `foot` (#398) is Guardian's: the feet's nozzles, dark with the thrust at zero
 * (no idle glow: a parked Guardian shows nothing) and fading in from it.
 */
export type NozzleGroup = 'main' | 'boost' | 'vernier' | 'foot';

/** One exhaust nozzle, in the frame of the node its plume is parented to. */
export interface Nozzle {
	/** Centre of the exit plane, metres. */
	readonly position: Vec3;
	/** Unit thrust axis: the way the exhaust leaves. */
	readonly direction: Vec3;
	/** Exit radius, metres. Plume widths and diamond spacing scale with it. */
	readonly radius: number;
	readonly group: NozzleGroup;
}

/** A unit vector along (x, y, z), for writing nozzle directions. */
export function unit(x: number, y: number, z: number): Vec3 {
	const l = Math.hypot(x, y, z);
	return { x: x / l, y: y / l, z: z / l };
}

/** A nozzle and its mirror image across x = 0, for craft that are left-right symmetric. */
export function pair(
	x: number,
	y: number,
	z: number,
	direction: Vec3,
	radius: number,
	group: NozzleGroup
): Nozzle[] {
	return [-1, 1].map((side) => ({ position: { x: side * x, y, z }, direction, radius, group }));
}
