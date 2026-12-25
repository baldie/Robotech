/**
 * The Veritech crouches on its nose wheel before the catapult throws it (#2980).
 * View only: main.ts reads the opening's phase and clock, tips
 * the drawn craft nose down about its rear wheels, and render/gear.ts runs the
 * nose leg up into the body so its tyre stays on the deck. The launch path
 * (core/intro/launch.ts) and its times stay as they are.
 */
import type { IntroPhase } from '../core/intro/launch';
import { multiply, rotateVector, smoothstep, type Quat, type Vec3 } from '../core/math';
import { TAKEOFF } from '../core/spare/takeoff';

/** How far and how fast. Taste guesses (pacing). */
export const CROUCH = {
	/** Radians nose down at the bottom, as in the ticket's mock. */
	angle: (4 * Math.PI) / 180,
	/** Ms the nose takes to sink, and then holds down until the catapult fires. */
	sinkMs: 1000,
	holdMs: 1000,
	/** Ms from the catapult firing to level again, past level once on the way. */
	springMs: 250,
	/** The same with reduced motion on: a plain ease back, no spring. */
	calmMs: 600
} as const;

/**
 * Where the tyres meet the deck under the craft's pivot, in the flight frame (y
 * up, z ahead), metres. Measured off the committed `vermillion` models:
 * tools/assets/gear-contact.test.ts holds the crouch to them.
 */
export const WHEELS = { y: -TAKEOFF.rideHeight, rear: -4.48, nose: 2.84 } as const;

/**
 * `?crouch=off` (#2980, standard since #3020): `view`, the kill switch. The word
 * is Battloid's crouch's too (core/guardian/cover pickCrouch): it turns off both.
 */
export function pickCatapultCrouch(search: string): boolean {
	const raw = new URLSearchParams(search).get('crouch')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Radians nose down, `ms` into the opening's `phase`: down late in the deck's
 * camera move, held, and back up as the catapult fires; briefly below 0 (nose
 * up) as the spring passes level. Exactly 0 at any other time.
 */
export function crouchAngle(
	phase: IntroPhase,
	ms: number,
	deckMs: number,
	reducedMotion: boolean
): number {
	if (phase === 'deck') {
		const down = deckMs - CROUCH.holdMs;
		return CROUCH.angle * smoothstep(down - CROUCH.sinkMs, down, ms);
	}
	if (phase !== 'launch') return 0;
	const u = Math.max(0, ms) / (reducedMotion ? CROUCH.calmMs : CROUCH.springMs);
	if (u >= 1) return 0;
	if (reducedMotion) return CROUCH.angle * (1 - smoothstep(0, 1, u));
	return CROUCH.angle * Math.cos(1.5 * Math.PI * u) * (1 - u) ** 2;
}

interface Stood {
	readonly position: Vec3;
	readonly orientation: Quat;
}

/** `pose` tipped `angle` radians nose down about where its rear tyres meet the deck. */
export function crouchedPose<P extends Stood>(pose: P, angle: number): P {
	if (angle === 0) return pose;
	const dip: Quat = { x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
	const rear: Vec3 = { x: 0, y: WHEELS.y, z: WHEELS.rear };
	const turned = rotateVector(dip, rear);
	const by = rotateVector(pose.orientation, {
		x: 0,
		y: rear.y - turned.y,
		z: rear.z - turned.z
	});
	return {
		...pose,
		position: {
			x: pose.position.x + by.x,
			y: pose.position.y + by.y,
			z: pose.position.z + by.z
		},
		orientation: multiply(pose.orientation, dip)
	};
}

/** Metres the nose leg runs up into the body at `angle`, along the body's own up, to keep its tyre on the deck. */
export function noseLegLift(angle: number): number {
	return (WHEELS.nose - WHEELS.rear) * Math.tan(angle);
}
