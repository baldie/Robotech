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
	/**
	 * A capture pose's machine already stood up as a Battloid on its feet
	 * (#701, `?at=reach`), the pivot at `position`, still: with Guardian on,
	 * the run starts so. Absent: a fighter in flight, as ever.
	 */
	stood?: boolean;
}

/**
 * Where `?intro=0` starts. `?at=breach` is a debug pose: about 1.1 km out in
 * front of the breach (mission/breach.ts, facing +Z: on the new ship the
 * right carrier's inner flank at canon x -300, y -126, z -227, #589; on the
 * old one the right elbow's inner face at x -418, y -160, z -126, #391), nose
 * on it, for looking at the hull up close without the flight there. The old
 * ship's bay is only 255 m across at canon size, so that is as far out as a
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
	// The breach's canon centre on the ship shown (mission/breach.ts: #391, #589).
	// The new ship's torso front (x -304) stands just behind the line out from its
	// breach, so the wound's pose there is 6 m further forward, as the breach's is.
	const old = pickSdf1(search) === 'old';
	const breach = old ? { x: -418, y: -160, z: -126 } : { x: -300, y: -126, z: -227 };
	if (at === 'breach') {
		// Turned 180 degrees about +Y: the nose (+Z) points down -Z, at the breach.
		return {
			position: shipPoint({ x: breach.x + 6, y: breach.y + 10, z: breach.z + 226 }),
			orientation: { x: 0, y: 1, z: 0, w: 0 }
		};
	}
	if (at === 'wound') {
		return {
			position: shipPoint({ x: breach.x + (old ? 0 : 6), y: breach.y + 8, z: breach.z + 210 }),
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
 * Which SDF-1 the space scene shows: David's CGTrader purchase (#282), posed in
 * attack mode with its left carrier's deck on the old deck (#281), sealed
 * (core/sealed.ts), the standard since #595 (verdict B); or the old one, the
 * Sketchfab model by Hakuru15, kept as the kill switch: Options -> Experimental
 * -> Old SDF-1, which stands for `?sdf1=old`.
 */
export type Sdf1Model = 'old' | 'new';

/** The SDF-1 the link asks for: `?sdf1=old` for Hakuru15's model, anything else the CGTrader one. */
export function pickSdf1(search: string): Sdf1Model {
	return new URLSearchParams(search).get('sdf1')?.trim().toLowerCase() === 'old' ? 'old' : 'new';
}

/** The sealed model id of the new SDF-1 (tools/assets/sealed.ts SEALED). */
export const NEW_SDF1_ID = 'sdf1b';

/**
 * How much the new SDF-1's paint is lifted (#636), a multiply on its albedo in
 * linear light. Its camo-grey maps average about 55/255 in sRGB, which reads near
 * black in space; this brings the hull to a mid-grey and keeps the pattern and the
 * blue legs, since a multiply only scales them. A guess, not yet seen by David.
 */
export const SDF1_TONE = 2.5;
/** The most a tuning link may lift it: past this the light panels burn out. */
export const SDF1_TONE_MAX = 6;

/** The lift the link asks for: `?sdf1tone=off` (the kill switch) for the paint as baked, a number to tune. */
export function pickSdf1Tone(search: string): number {
	const word = new URLSearchParams(search).get('sdf1tone')?.trim().toLowerCase();
	if (word === undefined || word === '') return SDF1_TONE;
	if (word === 'off') return 1;
	const value = Number(word);
	if (!Number.isFinite(value)) return SDF1_TONE;
	return Math.min(SDF1_TONE_MAX, Math.max(1, value));
}

/** The new SDF-1's materials left as they are: the black, the canopy glass and the engine glow. */
const UNTONED = new Set(['black', 'glass', 'black engine']);

/** Whether the lift applies to the new SDF-1's material of this name. */
export function tonesSdf1Material(name: string): boolean {
	return !UNTONED.has(name);
}
