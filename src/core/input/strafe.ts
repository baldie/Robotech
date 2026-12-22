/**
 * Strafing on the ground (#657, David: "\"a\" and \"d\" should strafe when on
 * foot, guardian, and battroid"). In the three ground modes the sideways keys
 * and sticks move the body sideways against its facing; they stop turning it.
 * Fighter is unchanged: A and D roll it, the left stick yaws it.
 *
 * What turns in each scheme, in Guardian and Battloid:
 * - Keyboard and mouse: the arrows, and the mouse's gun reticle pushed to the
 *   side of its cone (core/gun/aim edgeTurn), as before. A and D strafe.
 * - Pad: the right stick's x (free in the machine; its y tilts the view,
 *   #546), and LB / RB as before. The left stick's x strafes.
 * - Touch, drag: the second finger's sideways drag (its up drag still boosts
 *   past the gate). The first finger's sideways drag strafes.
 * - Touch, tilt: the bank still turns; tilt has no strafe (it is a yoke).
 *
 * On foot the stick was already sideways against the look (core/onfoot/pilot);
 * what changes there is that the body keeps facing the look while it moves
 * (`PilotTuning.faceLook`), so A and D side-step rather than turn it round.
 *
 * Ships standard; `?strafe=off` is the kill switch that brings back the old
 * turning everywhere. Engine-free: the DOM wiring is render/devices/flightInput.
 */
import { clamp } from '../math';

/** The ground modes' reading of the devices (#657): -1..1 each. */
export interface GroundSteer {
	/** Turn the body, positive to the right. */
	readonly turn: number;
	/** Move sideways against the facing, positive to the right. */
	readonly strafe: number;
}

/** `?strafe=off` (#657): the kill switch. Strafing is on unless it says off. */
export function pickStrafe(search: string): boolean {
	const raw = new URLSearchParams(search).get('strafe')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Keyboard (and the mouse, which turns through the reticle in the run): A/D strafe, the arrows turn. */
export function keyGround(keys: {
	readonly left: boolean;
	readonly right: boolean;
	readonly turnLeft: boolean;
	readonly turnRight: boolean;
}): GroundSteer {
	return {
		turn: Number(keys.turnRight) - Number(keys.turnLeft),
		strafe: Number(keys.right) - Number(keys.left)
	};
}

/** A pad: the left stick's x strafes; the right stick's x and the shoulder buttons turn. */
export function padGround(pad: {
	readonly leftX: number;
	readonly rightX: number;
	/** RB minus LB, the old roll. */
	readonly shoulders: number;
}): GroundSteer {
	return { turn: clamp(pad.rightX + pad.shoulders, -1, 1), strafe: clamp(pad.leftX, -1, 1) };
}

/**
 * Touch: the first finger's sideways drag strafes and the second finger's
 * turns (drag); tilt's bank turns and nothing strafes. Both -1..1, already
 * dead-zoned (core/input/touch).
 */
export function touchGround(t: {
	readonly tilt: boolean;
	readonly steerX: number;
	readonly leverX: number;
}): GroundSteer {
	return t.tilt ? { turn: t.steerX, strafe: 0 } : { turn: t.leverX, strafe: t.steerX };
}

/** Two readings together (keys and a thumb, say), each axis held to -1..1. */
export function addGround(a: GroundSteer, b: GroundSteer): GroundSteer {
	return { turn: clamp(a.turn + b.turn, -1, 1), strafe: clamp(a.strafe + b.strafe, -1, 1) };
}

/**
 * What turns and what strafes the machine this step (core/guardian): with a
 * ground reading (strafing on), its turn and strafe; without one
 * (`?strafe=off`, or nothing read it), the old way, the yaw and the roll both
 * turning and nothing strafing.
 */
export function groundInput(intent: {
	readonly yaw: number;
	readonly roll: number;
	readonly ground?: GroundSteer;
}): { turn: number; strafe: number } {
	const g = intent.ground;
	if (!g) return { turn: clamp(intent.yaw + intent.roll, -1, 1), strafe: 0 };
	return { turn: clamp(g.turn, -1, 1), strafe: clamp(g.strafe, -1, 1) };
}
