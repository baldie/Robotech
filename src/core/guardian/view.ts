/**
 * How Guardian mode (#218) looks and sounds from the chase seat: a street-level
 * camera, and the thuds of its feet. Engine-free; main.ts applies them.
 */
import type { ChaseView } from '../camera/chase';
import type { FlightState } from '../flight/model';
import { clamp, rotateVector, smoothstep, type Vec3 } from '../math';
import type { GuardianTuning } from './guardian';

/**
 * The street seat, relative to the craft along its heading: closer than the
 * flight's chase boom (32 m back, 8 up), so the machine is big in a small
 * street, and aimed down the street past it rather than at its back. Taste call.
 */
export const STREET_SEAT = { back: 22, up: 6.5, aimAhead: 12, aimUp: 2.5 } as const;

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
	x: a.x + (b.x - a.x) * t,
	y: a.y + (b.y - a.y) * t,
	z: a.z + (b.z - a.z) * t
});

/**
 * The chase view, eased toward the street seat as the transform runs (0 the
 * flight chase, 1 Guardian). In Guardian the craft is level, so its own
 * forward is the street's.
 */
export function streetView(chase: ChaseView, pose: FlightState, progress: number): ChaseView {
	const t = smoothstep(0, 1, progress);
	if (t === 0) return chase;
	const f = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(f.x, f.z) || 1;
	const ahead = { x: f.x / flat, y: 0, z: f.z / flat };
	const p = pose.position;
	const eye = {
		x: p.x - ahead.x * STREET_SEAT.back,
		y: p.y + STREET_SEAT.up,
		z: p.z - ahead.z * STREET_SEAT.back
	};
	const target = {
		x: p.x + ahead.x * STREET_SEAT.aimAhead,
		y: p.y + STREET_SEAT.aimUp,
		z: p.z + ahead.z * STREET_SEAT.aimAhead
	};
	return {
		...chase,
		eye: lerp(chase.eye, eye, t),
		target: lerp(chase.target, target, t)
	};
}

/** A thud: the camera's jolt (metres of aim, core/collision/shake) and the sound's strength (0..1). */
export interface Thud {
	readonly shake: number;
	readonly sound: number;
}

/** Each footfall while it walks. Taste call. */
export const footfallThud: Thud = { shake: 0.35, sound: 0.35 };

/**
 * A landing at `speed` m/s down: nothing below the tuning's thudSpeed (a step
 * down), then harder the faster, full at 25 m/s (a drop of about 14 m).
 */
export function landingThud(speed: number, t: GuardianTuning): Thud | null {
	if (speed < t.thudSpeed) return null;
	const k = clamp((speed - t.thudSpeed) / (25 - t.thudSpeed), 0, 1);
	return { shake: 0.6 + 1.6 * k, sound: 0.55 + 0.45 * k };
}

/**
 * `?seat=<degrees>` (#218, debug): swings the camera round the craft by that
 * much about the vertical, to see Guardian's silhouette side on or from the
 * front, for a card or a bug report. Null without it: the seat is behind.
 */
export function pickSeat(search: string): number | null {
	const raw = new URLSearchParams(search).get('seat')?.trim();
	const n = raw ? Number(raw) : NaN;
	return Number.isFinite(n) ? n : null;
}

/** The view swung `degrees` about the vertical through `centre`. */
export function orbit(view: ChaseView, centre: Vec3, degrees: number): ChaseView {
	if (degrees === 0) return view;
	const a = (degrees * Math.PI) / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const turn = (p: Vec3): Vec3 => {
		const dx = p.x - centre.x;
		const dz = p.z - centre.z;
		return { x: centre.x + dx * c + dz * s, y: p.y, z: centre.z - dx * s + dz * c };
	};
	return { ...view, eye: turn(view.eye), target: turn(view.target), up: { x: 0, y: 1, z: 0 } };
}
