/**
 * The Veritech's wings sweep back on boost (#2978, standard since #3021), in
 * Fighter in the city. View only: main.ts reads the run, render/transform turns the
 * wings and what hangs under them about their hinges, and the wingtip ribbons
 * follow the tips. Flight, the hit shape and where missiles leave from stay as
 * they are.
 */
import type { Vec3 } from '../core/math';

/** How far and how fast. Taste guesses (silhouettes). */
export const WING_SWEEP = {
	/** Radians further back than the model's own pose, as in the ticket's mock. */
	angle: (26 * Math.PI) / 180,
	/** Ms from spread to swept, and back. */
	ms: 330
} as const;

/**
 * The wings' hinges in the flight frame (x right, y up, z ahead), metres: the
 * rig's two wing pivots, averaged to a mirrored pair (./wingSweep.test).
 */
export const WING_HINGE = { x: 1.54, z: -0.28 } as const;

/** `?wingsweep=off` (#2978, standard since #3021): `view`, the kill switch: the wings stay spread. */
export function pickWingSweep(search: string): boolean {
	const raw = new URLSearchParams(search).get('wingsweep')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** What decides whether the wings are back. */
export interface WingSweepCue {
	readonly inCity: boolean;
	readonly form: 'fighter' | 'guardian' | 'battloid' | 'foot';
	/** On its landing wheels: they stay spread for the take-off roll. */
	readonly onWheels: boolean;
	readonly boost: boolean;
}

export function wingsBack({ inCity, form, onWheels, boost }: WingSweepCue): boolean {
	return inCity && form === 'fighter' && !onWheels && boost;
}

/** The sweep a frame on, 0 spread .. 1 back: it lands exactly on either end, so the pose holds still there. */
export function stepWingSweep(from: number, back: boolean, dtMs: number): number {
	const by = Math.max(0, dtMs) / WING_SWEEP.ms;
	return back ? Math.min(1, from + by) : Math.max(0, from - by);
}

/** Radians back at `amount`: slow out of either end and slow into the other. */
export function sweepAngle(amount: number): number {
	const k = Math.min(1, Math.max(0, amount));
	return k * k * (3 - 2 * k) * WING_SWEEP.angle;
}

/** A point on a spread wing (flight frame), carried back `angle` radians about that wing's hinge. */
export function sweptPoint(p: Vec3, angle: number): Vec3 {
	if (angle === 0) return p;
	const side = p.x < 0 ? -1 : 1;
	const out = Math.abs(p.x) - WING_HINGE.x;
	const ahead = p.z - WING_HINGE.z;
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	return {
		x: side * (WING_HINGE.x + out * c + ahead * s),
		y: p.y,
		z: WING_HINGE.z + ahead * c - out * s
	};
}
