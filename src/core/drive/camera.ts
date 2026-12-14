/**
 * The camera behind a driven car (#810): a chase seat low behind and above
 * the car, along the look, which swings round behind the heading as the car
 * turns (drive/drive `seatedPilot`). A wall between the car and the eye pulls
 * it in, as the shoulder camera's boom (core/onfoot/camera). The numbers are
 * pacing guesses, not yet seen by David.
 *
 * Engine-free.
 */
import type { Box } from '../collision/proxy';
import { approach } from '../math';
import { boomClear, type FootView } from '../onfoot/camera';
import type { Pilot } from '../onfoot/pilot';

export const DRIVE_CAMERA = {
	/** Metres behind the car's middle along the look. */
	back: 7,
	/** Metres over the street the eye sits. */
	up: 2.9,
	/** The boom's root over the car's middle (m): a roof's height. */
	root: 1.5,
	/** How far ahead the eye aims (m), and how high (m). */
	aim: 12,
	aimUp: 1.1,
	/** Seconds for the eye's height to follow a kerb or a ramp. */
	lag: 0.15,
	/** The eye keeps this far (m) off a wall. */
	clear: 0.25
} as const;

/** The camera this frame: `pilot` sits in the car where it is between steps. */
export function driveCamera(
	pilot: Pilot,
	previous: FootView | null,
	dtMs: number,
	boxes: readonly Box[]
): FootView {
	const c = DRIVE_CAMERA;
	const { x, z } = pilot.position;
	const floor = previous
		? approach(previous.floor, pilot.position.y, dtMs, c.lag)
		: pilot.position.y;
	// Along the look, tilted a little by it: the stick's look still swings the seat round.
	const tilt = Math.max(-0.3, Math.min(0.5, -pilot.pitch - 0.12));
	const dx = Math.sin(pilot.yaw),
		dz = Math.cos(pilot.yaw);
	const from = { x, y: floor + c.root, z };
	const want = {
		x: x - dx * c.back,
		y: floor + c.up + tilt * c.back * 0.5,
		z: z - dz * c.back
	};
	const t = boomClear(from, want, boxes, c.clear);
	const eye = {
		x: from.x + (want.x - from.x) * t,
		y: Math.max(floor + 0.5, from.y + (want.y - from.y) * t),
		z: from.z + (want.z - from.z) * t
	};
	return {
		eye,
		target: { x: x + dx * c.aim, y: floor + c.aimUp, z: z + dz * c.aim },
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		pivot: from,
		floor
	};
}
