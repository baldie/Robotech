import { cross, dot, length, sub, type Vec3 } from '../math';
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
 * Placement (#391): the inner face of the SDF-1's right elbow, the light-grey
 * joint block (material 1026) where the Daedalus, held out as the right
 * forearm, meets the upper arm. David pointed at it from free flight in front
 * of the ship: the viewer's left as seen from the front, -Z in world space
 * (the ship faces +X, so its own right is -Z).
 *
 * Measured 2026-12-09 by casting rays onto the slice model's triangles at
 * canon size, the ship at (-350, 0, 0) as in collision/sdf1.ts. The block's
 * inner face is flat at z -128 over x -440..-395, y -200..-120; beyond x -440
 * the thigh (1005) stands in front of it at z -105, and the Daedalus's own
 * inner side is at z -120..-138 from x -380 forward. The portal plane stands at
 * z -126, 2 m proud of the face, so the trigger fires before any hull proxy
 * can be reached, and faces +Z: into the open bay between the two elbows,
 * 255 m across to the Prometheus's elbow (z 127). The bay opens to the front
 * between the carriers (z -120..114), which is the way in (SDF1_WAY_IN).
 *
 * The chest held it until #391 (x -436, y -20, facing +X).
 *
 * Those are canon-size figures. The ship flies at SDF1_SCALE (src/core/
 * sdf1.ts), and the breach and hull box scale with it: the portal is a hole in
 * the hull, so it is 5x wider too.
 *
 * The window is 30 x 20 m at canon size (150 x 100 m in the game), wide enough
 * to hold the whole torn hole (core/breach/tear.ts), every tooth of it.
 */
export const SDF1_BREACH: Breach = {
	center: shipPoint({ x: -418, y: -160, z: -126 }),
	normal: { x: 0, y: 0, z: 1 },
	up: { x: 0, y: 1, z: 0 },
	halfWidth: shipLength(15),
	halfHeight: shipLength(10)
};

/**
 * How the breach is reached from open space (#391), canon-size figures: in at
 * the front between the two carriers, down the bay at the breach's height,
 * then a quarter turn of 90 m radius onto its normal and a straight run-in of
 * 66 m (330 m in the game) square on to the portal. The first point, the
 * mouth, lies outside the hull's box grown by the sequencer's 60 m pad; every
 * point after it is inside the box but clear of the hull proxies
 * (collision/sdf1.test.ts). The intruder's route and the barrier's keep-out
 * are built from it.
 */
export const SDF1_WAY_IN: readonly Vec3[] = (() => {
	const r = 90;
	const lane = -126 + 66 + r;
	const turn = (a: number) =>
		shipPoint({ x: -418 + r - r * Math.cos(a), y: -160, z: lane - r + r * Math.sin(a) });
	return [shipPoint({ x: 40, y: -160, z: lane }), turn(Math.PI / 2), turn(Math.PI / 4), turn(0)];
})();

/** The way in's length from its mouth to the portal, metres. */
export const SDF1_WAY_IN_LENGTH: number = [...SDF1_WAY_IN, SDF1_BREACH.center].reduce(
	(sum, p, i, all) => (i === 0 ? 0 : sum + length(sub(p, all[i - 1]!))),
	0
);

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
