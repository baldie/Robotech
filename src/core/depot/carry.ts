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
 * Minmei's disc case is held in the same fist (#918, `carriedTape`), stood
 * upright on its long edge (#955, David: "the disc should be vertical in the
 * hand, not horizontal"): gripped by its top edge, its faces toward the
 * pilot's sides (the label outward, to the right) the way a person carries
 * a record, long along the way the pilot faces, hanging under the fist so
 * the hand closes over that edge and goes into nothing else.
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
	/** Its depth (m, ITEM_SIZES 'tape/tape'): stood up (#955), its height under the fist. */
	tapeDepth: 0.124,
	/**
	 * Its top edge this far over the fist's centre (m, #955): inside the curled
	 * fingers, so the fist closes over the edge, the rest hanging below it.
	 */
	tapeBite: 0.015,
	/** The fist's reach from its centre (m, #955): the hand is no bigger, for clearance. */
	fist: 0.05,
	/** With no hand, the tape's top edge this high at the side (m): where the fist would be. */
	tapeUp: 0.72
} as const;

/** About its own x after the yaw (#955): on its long edge, its top (the label) to the pilot's right. */
export const TAPE_TIP = -Math.PI / 2;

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

/**
 * Minmei's disc case in the fist (#918, #955): its foot (its origin), yaw and
 * tip. Stood on its long edge (`TAPE_TIP`), so its face is upright and turned
 * to the pilot's sides; its top edge `tapeBite` over the fist's centre, its
 * thickness centred in the grip, its length centred under it. It rests on the
 * floor rather than going into it when the hand comes lower (the kneel).
 */
export function carriedTape(c: KitCarrier): {
	x: number;
	y: number;
	z: number;
	yaw: number;
	tip: number;
} {
	const yaw = c.facing - Math.PI / 2;
	const half = (CARRY.tapeDepth * CARRY.tapeScale) / 2;
	const thick = CARRY.tapeThick * CARRY.tapeScale;
	// Tipped, its thickness runs from its origin toward the pilot's right: back half of it to the left.
	const right = { x: Math.cos(c.facing), z: -Math.sin(c.facing) };
	const at = c.grip ?? {
		x: c.x + right.x * CARRY.side,
		y: c.y + CARRY.tapeUp - CARRY.tapeBite,
		z: c.z + right.z * CARRY.side
	};
	return {
		x: at.x - (right.x * thick) / 2,
		y: Math.max(c.y + half, at.y + CARRY.tapeBite - half),
		z: at.z - (right.z * thick) / 2,
		yaw,
		tip: TAPE_TIP
	};
}
