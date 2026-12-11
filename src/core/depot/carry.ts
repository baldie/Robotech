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
 */
import type { Vec3 } from '../math';

export const CARRY = {
	/** The handle's bar under the model's top (0.315 m, core/city/kits ITEM_SIZES): in the fist. */
	handle: 0.28,
	/** #446's place, with no hand: this far out to the right, this high, this far ahead (m). */
	side: 0.34,
	up: 0.42,
	ahead: 0.05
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
