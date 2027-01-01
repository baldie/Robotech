/**
 * The New Veritech (#4282), what everyone flies since #4342: the old Veritech, its clip, gear, gun,
 * missiles, cockpit and pilot, in the bodies of the two painted models of #4281 (./partSwap).
 * Looks only: it flies, stands and is hit as the old one. What core has of the old model that
 * shows (where its flames leave it) is said here again for this one.
 */
import { pair, unit, type Nozzle } from '../core/exhaust/nozzles';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import type { Vec3 } from '../core/math';

/** `?newveritech=off` (`view`, by the link only, #4342): every player's Veritech on this page is the old one. */
export function pickNewVeritech(search: string): boolean {
	return new URLSearchParams(search).get('newveritech')?.trim().toLowerCase() !== 'off';
}

/** The tail's flames, off tools/assets/blender/new_veritech.py's fighter, in metres as core/craft has today's. */
const TAIL: readonly Nozzle[] = [
	...pair(1.18, -1.2, 6.95, unit(0, 0, 1), 0.5, 'main'),
	...pair(1.3, 1.16, 4.55, unit(0, 0, 1), 0.36, 'boost'),
	...pair(1.3, 1.82, 4, unit(0, 0, 1), 0.3, 'boost')
];
/** In the flight frame, as core's `craft` turns them: half round, so its x and z change sign. */
const TAIL_AHEAD: readonly Nozzle[] = TAIL.map((n) => ({
	...n,
	position: { x: -n.position.x, y: n.position.y, z: -n.position.z },
	direction: { x: -n.direction.x, y: n.direction.y, z: -n.direction.z }
}));

export const craftNozzles = (isNew: boolean): readonly Nozzle[] =>
	isNew ? TAIL_AHEAD : CRAFTS[PLAYER_CRAFT].nozzles;

/** The two boots' soles, in the frame of the pivot each hangs from (today's lower tail nozzles). */
export const BOOTS = [
	{
		pivot: /Exhaust\.LOWER\.R_/,
		centre: { x: -0.745, y: 1.257, z: 0.846 },
		sole: { x: -0.389, y: 0.402, z: 0.829 }
	},
	{
		pivot: /Exhaust\.LOWERx\.L_/,
		centre: { x: 0.061, y: 1.443, z: 1.14 },
		sole: { x: 0.249, y: 0.367, z: 0.896 }
	}
] as const;

/** The nozzle in a boot's sole, or null on a pivot that carries none. */
export function bootNozzle(pivot: string): Nozzle | null {
	const boot = BOOTS.find((b) => b.pivot.test(pivot));
	if (!boot) return null;
	return { position: boot.centre, direction: boot.sole, radius: 0.75, group: 'foot' };
}

/** Down on one knee: today's (transformMarks KNEEL) but for the left boot, which the clip has flat already. */
export const NEW_KNEEL = {
	R: { hip: 0.1, knee: 1.5, ankle: 0 },
	L: { hip: -1.78, knee: 2.48, ankle: -0.7 }
} as const;

/** How much of the leg's swing in a walk its boot is turned back by: a long sole swung whole digs into the street. */
export const BOOT_FLAT = 0.8;

/** Its back boosters' exits, in the frame of the torso's pivot, for a Guardian's upper flames. */
export const BACK_NOZZLES: readonly Nozzle[] = [-1.7, 1.84].flatMap((x) =>
	[
		{ y: 1.82, z: 3.15, radius: 0.45 },
		{ y: 2.73, z: 2.4, radius: 0.38 }
	].map(({ y, z, radius }) => ({
		position: { x, y, z },
		direction: { x: 0, y: 0, z: 1 },
		radius,
		group: 'foot' as const
	}))
);

/** Its right wingtip in the flight frame, wings spread (metres). */
export const WINGTIP: Vec3 = { x: 5.98, y: -0.05, z: -4.65 };
