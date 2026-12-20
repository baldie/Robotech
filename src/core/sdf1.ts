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

/** The camera's field of view, radians: vertical on a landscape screen, horizontal on a portrait one. */
export const CAMERA_FOV = 0.83;

export interface SpawnPose {
	position: Vec3;
	orientation: Quat;
	/**
	 * A capture pose's machine already stood up as a Battloid on its feet
	 * (#701, `?at=reach`), the pivot at `position`, still: with Guardian on,
	 * the run starts so. `'guardian'` (#983, `?at=guardianstreet`): stood as
	 * Guardian instead. Absent: a fighter in flight, as ever.
	 */
	stood?: boolean | 'guardian';
	/** A capture pose's speed (m/s) in flight (#1513, `?at=landing`); absent: the flight model's mid speed. */
	speed?: number;
}

/**
 * Where `?intro=0` starts. `?at=breach` is a debug pose: about 1.1 km out in
 * front of the breach (mission/breach.ts, facing +Z: the right carrier's
 * inner flank at canon x -300, y -126, z -227, #589), nose on it, for looking
 * at the hull up close without the flight there. `?at=wound` is for the torn
 * hole (#195): about 1 km out, square on, a little above its centre so the
 * fighter does not cover it.
 * `?at=flank` is another: about 1.2 km off the Prometheus's outer flank,
 * turned to face it, for the hull side-on at a middle distance (#183).
 * `?at=close` is about 150 m off the same flank, looking down its length at
 * a slant, for the plating on a close pass (#207).
 * `?at=deck` (#2266, a capture pose) is low and slow over the Prometheus's
 * deck, aft and heading for the bow, the nose a touch down: the gear comes
 * down and, the throttle shut, it sets down on the deck.
 * Anything else is the free-flight spawn.
 */
export function pickSpawn(search: string): SpawnPose {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	// The breach's canon centre (mission/breach.ts: #589). The torso front (x -304)
	// stands just behind the line out from it, so the wound's pose is 6 m further
	// forward, as the breach's is.
	const breach = { x: -300, y: -126, z: -227 };
	if (at === 'breach') {
		// Turned 180 degrees about +Y: the nose (+Z) points down -Z, at the breach.
		return {
			position: shipPoint({ x: breach.x + 6, y: breach.y + 10, z: breach.z + 226 }),
			orientation: { x: 0, y: 1, z: 0, w: 0 }
		};
	}
	if (at === 'wound') {
		return {
			position: shipPoint({ x: breach.x + 6, y: breach.y + 8, z: breach.z + 210 }),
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
	if (at === 'deck') {
		// Over carrier 1011's deck (collision/sdf1b: x -427..-47, top -117.9, z
		// 104.6..235.3) ahead of its island, 12 m up, nose along +X and 6 degrees down.
		const yaw = Math.PI / 4,
			pitch = (6 * Math.PI) / 360;
		return {
			position: { x: shipLength(-262), y: shipLength(-117.9) + 12, z: shipLength(170) },
			// A yaw of +90 degrees, then the nose down about the wings.
			orientation: {
				x: Math.cos(yaw) * Math.sin(pitch),
				y: Math.sin(yaw) * Math.cos(pitch),
				z: -Math.sin(yaw) * Math.sin(pitch),
				w: Math.cos(yaw) * Math.cos(pitch)
			},
			speed: 40
		};
	}
	return { position: { ...SPAWN_POSITION }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
}

/**
 * The sealed model id of the SDF-1 the space scene shows (tools/assets/sealed.ts
 * SEALED): David's CGTrader purchase (#282), posed in attack mode with its left
 * carrier's deck on the old deck (#281), sealed (core/sealed.ts). The standard
 * since #595 (verdict B); the old one, the Sketchfab model by Hakuru15, was
 * retired in #717.
 */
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
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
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
