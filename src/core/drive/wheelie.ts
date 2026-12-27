/**
 * The Cyclone's wheelie (#3235, David: "If the player is going fast enough they
 * should be able to pull down on the controls to lift the front wheels"). Fast
 * enough, with the Accelerate button (#3294) held, the stick pulled back lifts
 * the front wheel, as far as it is pulled; either let go, the wheel comes back
 * down. Braking hard, off the button, does the opposite: the nose dives and the
 * back wheel goes light.
 *
 * It is one signed angle on the ride's record (`Drive.wheelie`), stepped on the
 * fixed tick. Nothing it meets is changed by it: only the view reads it, to
 * turn the bike about the axle of the wheel that stays down (`reared`).
 *
 * Every number is a guess (taste:pacing), to change by riding it.
 */
import { clamp, multiply, rotateVector, sub, type Quat, type Vec3 } from '../math';

/** One end coming up off the road: when, how far and how fast. */
export interface LiftTuning {
	/** At this speed or faster (m/s) it comes up... */
	readonly from: number;
	/** ...and once up, stays until slower than this. */
	readonly keep: number;
	/** The furthest it comes up (radians). */
	readonly most: number;
}

export interface WheelieTuning {
	/** The front wheel, pulled up on the throttle. */
	readonly front: LiftTuning;
	/** The back wheel, under the brake. */
	readonly back: LiftTuning;
	/** How fast either comes up, and goes back down, per second (an easing). */
	readonly up: number;
	readonly down: number;
}

export const WHEELIE: WheelieTuning = {
	// 54 km/h: under a second from a standstill, so never on a tap of the button.
	front: { from: 15, keep: 11, most: 0.5 },
	back: { from: 10, keep: 3, most: 0.12 },
	up: 9,
	down: 5
};

/** The Cyclone's axles as made (m, its frame, measured on the model): over the road, and ahead of its middle. */
export const CYCLONE_AXLES = {
	front: { up: 0.368, ahead: 0.648 },
	rear: { up: 0.368, ahead: -0.832 }
} as const;

/** `?wheelie=on` (Options > Experimental > Cyclone wheelie, #3235): `sim`. Off, pulling back brakes over a held button and no wheel leaves the road. */
export function pickWheelie(search: string): boolean {
	return new URLSearchParams(search).get('wheelie')?.trim().toLowerCase() === 'on';
}

/** Nearer the road than this (radians, under a millimetre at the tyre), it is down. */
const DOWN = 5e-4;

/**
 * The angle one step on (radians): + the front wheel up, - the back one.
 * `ask`: what the hands want, 1 the front all the way up .. -1 the hardest
 * braking. `speed` along the nose, m/s. `was` is what it stood at.
 */
export function wheelieStep(
	was: number,
	ask: number,
	speed: number,
	dt: number,
	t: WheelieTuning = WHEELIE
): number {
	const end = ask > 0 ? t.front : t.back;
	// Up already, that way, it stays up at less speed than lifted it.
	const enough = was * ask > 0 ? end.keep : end.from;
	const want = ask !== 0 && speed >= enough ? clamp(ask, -1, 1) * end.most : 0;
	// One wheel comes down before the other goes up.
	const rising = was * want >= 0 && Math.abs(want) > Math.abs(was);
	const now = was + (want - was) * (1 - Math.exp(-(rising ? t.up : t.down) * dt));
	return want === 0 && Math.abs(now) < DOWN ? 0 : now;
}

/**
 * A Cyclone turned by `turn` with one wheel up by `angle`: how it is turned
 * then, and how far its frame's origin moves, so the axle of the wheel that
 * stays down stays where it was, and with it that wheel on the road.
 */
export function reared(turn: Quat, angle: number): { readonly turn: Quat; readonly shift: Vec3 } {
	const { up, ahead } = angle > 0 ? CYCLONE_AXLES.rear : CYCLONE_AXLES.front;
	const axle = { x: 0, y: up, z: ahead };
	// + is its nose up: a turn back about its own width, whatever way it leans.
	const by = { x: -Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
	return {
		turn: multiply(turn, by),
		shift: rotateVector(turn, sub(axle, rotateVector(by, axle)))
	};
}
