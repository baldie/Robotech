/**
 * Where the carried repair kit is drawn (#862): hanging by its handle from
 * the pilot's right fist, which render/city/pilotView reads off the posed
 * rig each frame (`grip`), so it swings with the walk and goes wherever the
 * hand goes, standing, running, crouched, in the air or in a lift. The box
 * stays upright under the fist, long along the way the pilot faces, and
 * rests on the floor rather than going through it when the hand comes lower
 * than the box is tall (the kneel).
 *
 * Without a hand (`?carrypose=off`, core/onfoot/pilotRig pickCarryPose), it
 * hangs at the pilot's side as #446 drew it. Engine-free.
 *
 * Minmei's tape is held in the same fist (#918, `carriedTape`): flat in the
 * grip, long along the way the pilot faces, so its ends show either side.
 */
import type { Vec3 } from '../math';

export const CARRY = {
	/** The handle's bar under the model's top (0.315 m, core/city/kits ITEM_SIZES): in the fist. */
	handle: 0.28,
	/** #446's place, with no hand: this far out to the right, this high, this far ahead (m). */
	side: 0.34,
	up: 0.42,
	ahead: 0.05,
	/**
	 * Out of its shop the tape is drawn half again its size (#918), as its
	 * stand-in always was (render/city/cassetteView), so it reads in the fist
	 * and on the street. A guess (taste: materials), not yet seen by David.
	 */
	tapeScale: 1.5,
	/** The tape's thickness (m, core/city/kits ITEM_SIZES 'tape/tape'): its middle in the fist. */
	tapeThick: 0.024,
	/** With no hand, the tape this high at the side (m): where the fist would be. */
	tapeUp: 0.72
} as const;

export interface KitCarrier {
	/** The pilot's soles. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The pilot's heading (radians, 0 faces +z, turning toward +x). */
	readonly facing: number;
	/** The right fist's centre this frame, in the scene (m); absent, #446's place at the side. */
	readonly grip?: Vec3;
}

/** The kit's foot (its origin) in the scene and its yaw, long along the way the pilot faces. */
export function carriedKit(c: KitCarrier): { x: number; y: number; z: number; yaw: number } {
	const yaw = c.facing - Math.PI / 2;
	if (c.grip) return { x: c.grip.x, y: Math.max(c.y, c.grip.y - CARRY.handle), z: c.grip.z, yaw };
	const ahead = { x: Math.sin(c.facing), z: Math.cos(c.facing) };
	const side = { x: ahead.z, z: -ahead.x };
	return {
		x: c.x + side.x * CARRY.side + ahead.x * CARRY.ahead,
		y: c.y + CARRY.up,
		z: c.z + side.z * CARRY.side + ahead.z * CARRY.ahead,
		yaw
	};
}

/** Minmei's tape in the fist (#918): its foot (its origin) and yaw, flat, long along the way the pilot faces. */
export function carriedTape(c: KitCarrier): { x: number; y: number; z: number; yaw: number } {
	const yaw = c.facing - Math.PI / 2;
	if (c.grip)
		return { x: c.grip.x, y: c.grip.y - (CARRY.tapeThick * CARRY.tapeScale) / 2, z: c.grip.z, yaw };
	const side = { x: Math.cos(c.facing), z: -Math.sin(c.facing) };
	return {
		x: c.x + side.x * CARRY.side,
		y: c.y + CARRY.tapeUp,
		z: c.z + side.z * CARRY.side,
		yaw
	};
}
