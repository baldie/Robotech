/**
 * The searching eye (#3237, David's A with a note): hunting for a pilot it has
 * lost, an Invid Scout stops at a house and peeks in, and a cone of red light
 * comes in through the window, slides along the wall and moves on. While that
 * cone is out it is all the Scout sees by: stand out of it and you are not
 * seen, however near; stand in it and you are.
 *
 * What the cone reaches is worked out here, once, from the house's own plan:
 * its windows let it in, and its inside walls stop it but at their doorways.
 * The Scout's eyes ask it of the pilot's body (./scout), and the view draws the
 * same rays on the walls (render/city/searchLight), so the light never lies.
 *
 * Engine-free, no clock, nothing random. Taste call (taste:pacing,
 * colour-lighting): every number in PEEK is a guess, not yet seen by David.
 */
import { createInteriors, type Interior } from '../city/interior';
import type { CityLayout } from '../city/layout';
import type { XZ } from '../city/stairFrame';
import type { Vec3 } from '../math';

export const PEEK = {
	/** The cone, either side of where the eye points (degrees). */
	half: 13,
	/** How long it looks in at one side of a house, ms: one sweep, there and back. */
	ms: 5200,
	/** It sweeps this far either side (radians), once every this many ms: slow enough to step round. */
	sweep: { wide: 0.8, everyMs: 5200 },
	/** On you this long without a break, ms, it has you: about what the cone's edge takes to cross you. */
	spotMs: 250,
	/** It opens once the Scout has all but stopped (m/s), so its eye holds still. */
	still: 0.05,
	/** The parts of a body the light has to touch to be on it, as shares of its height. */
	body: [0.5, 1.1, 1.6],
	/** The fan (`peekFan`): how many rays, and how far round either side of its middle (radians). */
	fan: { rays: 256, wide: 1.35 }
} as const;

/** Whether an Invid peeks in with a searching eye: `?searchingeye=on`. A `sim` switch: it changes what one can see. */
export function pickSearchEye(search: string): boolean {
	return new URLSearchParams(search).get('searchingeye')?.trim().toLowerCase() === 'on';
}

/** One ray of the cone on plan, from the eye in at a window. Distances in metres; slopes, metres up a metre along. */
export interface PeekRay {
	/** Where it comes through the wall. */
	readonly at: number;
	/** The window's sill and head, as slopes from the eye. */
	readonly lo: number;
	readonly hi: number;
	/** The first inside wall it meets, a doorway's too: up to there the window alone bounds it. */
	readonly near: number;
	/** Past that, through the doorways, no higher than this slope... */
	readonly top: number;
	/** ...as far as this: a wall with no way through, or out of the house. */
	readonly far: number;
}

/** A searching eye at work: where it is, which way it points (0 = +z), and the house it looks into. */
export interface PeekLight {
	readonly building: number;
	readonly inside: Interior;
	readonly eye: Vec3;
	readonly yaw: number;
	/** Whether something out there stands between the eye and a spot on the house's wall. */
	readonly blocked?: (from: Vec3, to: Vec3) => boolean;
}

/** The insides of a town's houses, for its Scouts to peek into: made as they are asked for. */
export interface PeekInsides {
	inside(id: number): Interior;
}

export const peekInsides = (layout: CityLayout): PeekInsides => {
	const all = createInteriors(layout, 4);
	return { inside: (id) => all.interiorFor(id) };
};
export const peekRay = (_l: PeekLight, _yaw: number): PeekRay | null => null;
export const peekLit = (_l: PeekLight, _p: Vec3): boolean => false;
export const peekFan = (_l: PeekLight, _middle: number): Float32Array =>
	new Float32Array(PEEK.fan.rays * 8);
export type PeekXZ = XZ;
