import type { Quat, Vec3 } from './math';

/**
 * The SDF-1 flies at five times its canon size: about 6 km standing, against
 * Canon.md's 1,210 m. David's verdict B on #96, a recorded canon departure
 * (Decisions/0014). Change it here and everything measured from the ship
 * follows: the rendered model, the collision proxies, the breach, the
 * Prometheus deck, the spawn and the shadow range.
 *
 * The asset itself stays at canon size (tools/assets/config.ts checks it
 * against Canon.md); scene.ts scales the loaded model by this at runtime.
 */
export const SDF1_SCALE = 5;

/**
 * A point measured on the canon-size ship, as it stood at (-350, 0, 0), in
 * world space at SDF1_SCALE. The ship scales about the world origin, so the
 * figures measured on 2026-12-05 (sdf1.ts, breach.ts) stay the source of
 * truth and every derived position is one multiplication away from them.
 */
export function shipPoint(p: Vec3): Vec3 {
	return { x: p.x * SDF1_SCALE, y: p.y * SDF1_SCALE, z: p.z * SDF1_SCALE };
}

/** A length measured on the canon-size ship, at SDF1_SCALE. */
export function shipLength(metres: number): number {
	return metres * SDF1_SCALE;
}

/** Where scene.ts puts the model's root: it was measured at (-350, 0, 0). */
export const SDF1_POSITION: Vec3 = shipPoint({ x: -350, y: 0, z: 0 });

/**
 * The free-flight spawn (`?intro=0`): the same view of the ship as at canon
 * size, from (0, 0, -1150) on that scale, so the whole hull is in frame ahead
 * and to the left.
 */
export const SPAWN_POSITION: Vec3 = shipPoint({ x: 0, y: 0, z: -1150 });

/**
 * The chase camera's near plane. Depth precision falls off with the square of
 * distance over it, so it grows with the ship (0.5 m at canon size): the 5x
 * hull, five times farther off, resolves as finely as it did (#79). Nothing
 * comes nearer than the chase seat's 30 m but the hull itself. The shadow
 * cascades split from it too (render/lighting/looks.ts shadowSplits).
 */
export const CAMERA_NEAR = 0.5 * SDF1_SCALE;

export interface SpawnPose {
	position: Vec3;
	orientation: Quat;
}

/**
 * Where `?intro=0` starts. `?at=breach` is a debug pose: about 1.1 km out in
 * front of the breach (mission/breach.ts, the portal on the right elbow's
 * inner face at canon x -418, y -160, z -126, facing +Z; #391), nose on it,
 * for looking at the hull up close without the flight there. The bay in
 * front of it is only 255 m across at canon size, so that is as far out as a
 * square-on view goes. `?at=wound` is for the torn hole (#195): about 1 km
 * out, square on, a little above its centre so the fighter does not cover it.
 * `?at=flank` is another: about 1.2 km off the Prometheus's outer flank,
 * turned to face it, for the hull side-on at a middle distance (#183).
 * `?at=close` is about 150 m off the same flank, looking down its length at
 * a slant, for the plating on a close pass (#207).
 * Anything else is the free-flight spawn.
 */
export function pickSpawn(search: string): SpawnPose {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	if (at === 'breach') {
		// Turned 180 degrees about +Y: the nose (+Z) points down -Z, at the elbow.
		return {
			position: shipPoint({ x: -418 + 6, y: -150, z: -126 + 226 }),
			orientation: { x: 0, y: 1, z: 0, w: 0 }
		};
	}
	if (at === 'wound') {
		return {
			position: shipPoint({ x: -418, y: -152, z: -126 + 210 }),
			orientation: { x: 0, y: 1, z: 0, w: 0 }
		};
	}
	if (at === 'flank') {
		// Turned 180 degrees about +Y: the nose (+Z) points down -Z, at the flank.
		return {
			position: shipPoint({ x: -220, y: -150, z: 245 + 240 }),
			orientation: { x: 0, y: 1, z: 0, w: 0 }
		};
	}
	if (at === 'close') {
		// Turned 160 degrees about +Y: the nose (+Z) points at the flank (-Z) and a
		// little along it (+X). The chase eye is 32 m further back: about 150 m out.
		const turn = (160 * Math.PI) / 360;
		return {
			position: shipPoint({ x: -260, y: -160, z: 245 + 24 }),
			orientation: { x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) }
		};
	}
	return { position: { ...SPAWN_POSITION }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
}

/**
 * Which SDF-1 the space scene shows (#282): today's (the Sketchfab model by
 * Hakuru15) or David's CGTrader purchase, posed in attack mode with its left
 * carrier's deck on today's deck (#281), sealed (core/sealed.ts). Options ->
 * Experimental -> New SDF-1, which stands for `?sdf1=new`.
 */
export type Sdf1Model = 'today' | 'new';

/** The SDF-1 the link asks for: `?sdf1=new` for the CGTrader model, anything else today's. */
export function pickSdf1(search: string): Sdf1Model {
	return new URLSearchParams(search).get('sdf1')?.trim().toLowerCase() === 'new' ? 'new' : 'today';
}

/** The sealed model id of the new SDF-1 (tools/assets/sealed.ts SEALED). */
export const NEW_SDF1_ID = 'sdf1b';
