import { cross, dot, type Vec3 } from '../math';
import { shipLength, shipPoint } from '../sdf1';

/**
 * The breach the intruder runs for: a dark portal on the SDF-1's hull with a
 * trigger plane (spec, beat 7: "a portal, not an interior").
 */
export interface Breach {
	/** Centre of the portal plane, world space. */
	readonly center: Vec3;
	/** Outward unit normal: the side the player approaches from. */
	readonly normal: Vec3;
	/** Unit vector along the opening's height, perpendicular to the normal. */
	readonly up: Vec3;
	readonly halfWidth: number;
	readonly halfHeight: number;
}

/*
 * Placement, measured rather than guessed (2026-12-05). The sdf1 slice model's
 * glTF bounds are x ±302.6, y ±605.0 (its 1,210 m length stands vertical: the
 * model is in attack configuration), z ±245.1. Babylon's glTF loader mirrors x,
 * and scene.ts places the ship at (-350, 0, 0), so in world space the hull
 * spans x -652.6..-47.4, y -605..605, z -245.1..245.1. Its front faces +x,
 * towards the player's spawn at (0, 0, -1150).
 *
 * Rays cast along -x onto the real triangles put the chest - between the head
 * above and the two arms (Prometheus, Daedalus) that reach out to x -92 below
 * y -100 - at x -438 to -463 for y -75..25, z -150..150; within the opening
 * below the nearest surface is x -438 (a centreline rib at y -50) and the rest
 * sits at -445..-460. The portal plane stands at x -436, just proud of all of
 * it, so the trigger fires before any hull proxy volume can be reached. The
 * corridor in front of it along +x is clear: the arms are at y < -100.
 *
 * Those are canon-size figures. The ship flies at SDF1_SCALE (src/core/
 * sdf1.ts), and the breach and hull box scale with it: the portal is a hole in
 * the hull, so it is 5x wider too.
 *
 * The window is 30 x 20 m at canon size (150 x 100 m in the game), half the
 * 60 x 40 m it was before #343 halved the torn hole (core/breach/tear.ts):
 * still wide enough to hold the whole hole, every tooth of it.
 */
export const SDF1_BREACH: Breach = {
	center: shipPoint({ x: -436, y: -20, z: 0 }),
	normal: { x: 1, y: 0, z: 0 },
	up: { x: 0, y: 1, z: 0 },
	halfWidth: shipLength(15),
	halfHeight: shipLength(10)
};

/** Bounding box of the hull in world space, from the same measurement. */
export const SDF1_HULL = {
	min: shipPoint({ x: -652.6, y: -605, z: -245.1 }),
	max: shipPoint({ x: -47.4, y: 605, z: 245.1 })
} as const;

/** True when the step from `from` to `to` passes inward through the opening. */
export function crossedPortal(breach: Breach, from: Vec3, to: Vec3): boolean {
	const { center: c, normal: n, up } = breach;
	const before = dot({ x: from.x - c.x, y: from.y - c.y, z: from.z - c.z }, n);
	const after = dot({ x: to.x - c.x, y: to.y - c.y, z: to.z - c.z }, n);
	if (!(before > 0 && after <= 0)) return false;
	const t = before / (before - after);
	const hit = {
		x: from.x + (to.x - from.x) * t - c.x,
		y: from.y + (to.y - from.y) * t - c.y,
		z: from.z + (to.z - from.z) * t - c.z
	};
	const side = cross(n, up);
	return (
		Math.abs(dot(hit, up)) <= breach.halfHeight && Math.abs(dot(hit, side)) <= breach.halfWidth
	);
}
