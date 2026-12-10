import { cross, dot, length, sub, type Vec3 } from '../math';
import { shipLength, shipPoint, type Sdf1Model } from '../sdf1';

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

/**
 * Everything the mission measures on the SDF-1 shown (#589): the breach, the
 * way in to it and the hull's box. One per model, as the collision proxies are
 * (collision/sdf1b.ts hullProxies); the run takes the one its ship is.
 */
export interface Sdf1Layout {
	readonly model: Sdf1Model;
	readonly breach: Breach;
	/**
	 * How the breach is reached from open space (#391): in at the front between
	 * the two carriers, down the bay at the breach's height, then a quarter turn
	 * of 90 m radius (canon) onto its normal and a straight run-in of 66 m (330 m
	 * in the game) square on to the portal. The first point, the mouth, lies
	 * outside the hull's box grown by the sequencer's 60 m pad; every point
	 * after it is inside the box but clear of the hull proxies
	 * (collision/sdf1.test.ts). The intruder's route and the barrier's keep-out
	 * are built from it.
	 */
	readonly wayIn: readonly Vec3[];
	/** The way in's length from its mouth to the portal, metres. */
	readonly wayInLength: number;
	/** Bounding box of the hull in world space. */
	readonly hull: { readonly min: Vec3; readonly max: Vec3 };
}

/** The 30 x 20 m window (canon) of a portal on a face looking along +Z. */
function portal(x: number, y: number, z: number): Breach {
	return {
		center: shipPoint({ x, y, z }),
		normal: { x: 0, y: 0, z: 1 },
		up: { x: 0, y: 1, z: 0 },
		halfWidth: shipLength(15),
		halfHeight: shipLength(10)
	};
}

/**
 * The way in to a portal at canon (x, y, z) facing +Z: the mouth at canon x 40,
 * in front of both ships' bows, then the turn and the run-in.
 */
function wayInTo(x: number, y: number, z: number): Vec3[] {
	const r = 90;
	const lane = z + 66 + r;
	const turn = (a: number) =>
		shipPoint({ x: x + r - r * Math.cos(a), y, z: lane - r + r * Math.sin(a) });
	return [shipPoint({ x: 40, y, z: lane }), turn(Math.PI / 2), turn(Math.PI / 4), turn(0)];
}

function layout(
	model: Sdf1Model,
	at: { x: number; y: number; z: number },
	hull: { min: Vec3; max: Vec3 }
): Sdf1Layout {
	const breach = portal(at.x, at.y, at.z);
	const wayIn = wayInTo(at.x, at.y, at.z);
	const wayInLength = [...wayIn, breach.center].reduce(
		(sum, p, i, all) => (i === 0 ? 0 : sum + length(sub(p, all[i - 1]!))),
		0
	);
	return {
		model,
		breach,
		wayIn,
		wayInLength,
		hull: { min: shipPoint(hull.min), max: shipPoint(hull.max) }
	};
}

/*
 * The old ship (Hakuru15's, `?sdf1=old`), placement #391: the inner face of
 * its right elbow, the light-grey joint block (material 1026) where the
 * Daedalus, held out as the right forearm, meets the upper arm. David pointed
 * at it from free flight in front of the ship: the viewer's left as seen from
 * the front, -Z in world space (the ship faces +X, so its own right is -Z).
 *
 * Measured 2026-12-09 by casting rays onto the slice model's triangles at
 * canon size, the ship at (-350, 0, 0) as in collision/sdf1.ts. The block's
 * inner face is flat at z -128 over x -440..-395, y -200..-120; beyond x -440
 * the thigh (1005) stands in front of it at z -105, and the Daedalus's own
 * inner side is at z -120..-138 from x -380 forward. The portal plane stands at
 * z -126, 2 m proud of the face, so the trigger fires before any hull proxy
 * can be reached, and faces +Z: into the open bay between the two elbows,
 * 255 m across to the Prometheus's elbow (z 127). The bay opens to the front
 * between the carriers (z -120..114), which is the way in.
 *
 * Those are canon-size figures. The ship flies at SDF1_SCALE (src/core/
 * sdf1.ts), and the breach and hull box scale with it: the portal is a hole in
 * the hull, so it is 5x wider too.
 *
 * The window is 30 x 20 m at canon size (150 x 100 m in the game), wide enough
 * to hold the whole torn hole (core/breach/tear.ts), every tooth of it.
 */
export const OLD_SDF1_LAYOUT: Sdf1Layout = layout(
	'old',
	{ x: -418, y: -160, z: -126 },
	{ min: { x: -652.6, y: -605, z: -245.1 }, max: { x: -47.4, y: 605, z: 245.1 } }
);

/*
 * The new ship (the CGTrader model, #282; the standard since #595 verdict B),
 * placement #589: the inner flank of its right carrier (the Daedalus, Canon.md),
 * near the stern, where the hand holds it. The ship has no elbow in the bay:
 * its forearms hang behind the carriers, at x -450 and beyond, behind the
 * torso's front.
 *
 * Measured 2026-12-10 by casting rays onto the posed model's triangles, opened
 * from its sealed blob in memory, at canon size in the frame of
 * collision/sdf1b.ts. The carrier's inner flank is flat at z -229 over
 * x -330..-100, y -138..-114; above it the deck's edge, below it the hull
 * steps in to z -237..-240. The portal, 30 x 20 m, takes x -315..-285,
 * y -136..-116, its plane 2 m proud of the face at z -227, facing +Z into the
 * bay between the carriers: 333 m across to the Prometheus's inner flank
 * (z 104). Its way in clears the torso's front (x -304) by the length of the
 * turn: the lane runs at z -71, in front of the chest, and the turn ends at
 * x -300, z -161, off the torso's side (z -94).
 *
 * The hull's box is the posed model's bounds (public/assets/sealed/sealed.json
 * `pose.proxies` reach them to a tenth of a metre).
 */
export const NEW_SDF1_LAYOUT: Sdf1Layout = layout(
	'new',
	{ x: -300, y: -126, z: -227 },
	{ min: { x: -614.4, y: -751.1, z: -388.9 }, max: { x: -47, y: 526.7, z: 268.5 } }
);

/** The layout of the SDF-1 shown. */
export function sdf1Layout(model: Sdf1Model): Sdf1Layout {
	return model === 'old' ? OLD_SDF1_LAYOUT : NEW_SDF1_LAYOUT;
}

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
