import type { Vec3 } from '../flight/model';

/**
 * Which throttle a nozzle answers to. `main` runs with the throttle, `boost`
 * lights only on boost, and `vernier` runs at a fraction of the main thrust.
 */
export type NozzleGroup = 'main' | 'boost' | 'vernier';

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

function unit(x: number, y: number, z: number): Vec3 {
	const l = Math.hypot(x, y, z);
	return { x: x / l, y: y / l, z: z / l };
}

function pair(
	x: number,
	y: number,
	z: number,
	direction: Vec3,
	radius: number,
	group: NozzleGroup
) {
	return [-1, 1].map((side) => ({ position: { x: side * x, y, z }, direction, radius, group }));
}

/**
 * The Veritech flown by main.ts (`public/assets/vermillion`, a VF-1 with FAST
 * packs), in the flight pivot's frame: nose +Z, which is the loaded model
 * turned half round, so (x, y, -z) of the glTF.
 *
 * Measured from the processed geometry, not guessed: the rear-most ring of the
 * `Engine_Nozzle.003` mesh sits at glTF z = 7.12 (the tail of a 14.23 m model),
 * centred at x = -1.09 and 1.25 (the model is 0.08 m off-centre; the mean is
 * used), y = -0.94, about 0.6 m across. The FAST pack's
 * `FastPackBoostNozzle` exits are at glTF z = 3.1-3.2, x = +-1.23, y = 1.5-1.8,
 * about 0.45 m across, also facing aft. Re-measure if the model changes.
 */
export const VERITECH_NOZZLES: readonly Nozzle[] = [
	...pair(1.17, -0.94, -7.12, unit(0, 0, -1), 0.6, 'main'),
	...pair(1.23, 1.7, -3.2, unit(0, 0, -1), 0.42, 'boost')
];

/**
 * The Female Power Armor (`public/assets/meltrandi`), in the intruder's
 * alignment frame before mission.ts pitches it into flight: standing upright,
 * facing +Z, feet at y = -8.4.
 *
 * Sources give it two main thrusters in its large backpack plus verniers
 * (Canon.md, Female Power Armor exhaust). The mesh is a single-texture scan
 * with no named parts, so the exits come from the geometry: the backpack is
 * the block behind the torso (rear face at z = -5.1, x = +-2.4), and its
 * underside drops lowest (y = 0.7-1.1) at x = -0.8..0.4, z = -3.6..-4.4: the
 * two main nozzles sit there side by side, firing down and slightly aft.
 * Each sole has deep recesses (up to 3 m into the foot) around x = +-1.4..2.2,
 * the leg verniers, firing straight down. Pitched 70 degrees into flight,
 * both point backward. Positions are the least certain in this file: a
 * scan-like mesh hides its nozzles, so check them in the game.
 */
export const QUADRONO_NOZZLES: readonly Nozzle[] = [
	...pair(0.9, 1.0, -4.1, unit(0, -1, -0.35), 0.6, 'main'),
	...pair(1.8, -8.2, -0.9, unit(0, -1, 0), 0.65, 'vernier')
];

/** Two unit vectors that, with `axis`, make an orthonormal frame. */
export function nozzleBasis(axis: Vec3): { side: Vec3; up: Vec3 } {
	// Any vector not parallel to the axis seeds the cross products.
	const seed = Math.abs(axis.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
	const side = unit(
		seed.y * axis.z - seed.z * axis.y,
		seed.z * axis.x - seed.x * axis.z,
		seed.x * axis.y - seed.y * axis.x
	);
	const up = {
		x: axis.y * side.z - axis.z * side.y,
		y: axis.z * side.x - axis.x * side.z,
		z: axis.x * side.y - axis.y * side.x
	};
	return { side, up };
}
