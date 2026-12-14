/**
 * The shot camera (#1315, capture and debug only): `?shotcam=` aims the eye
 * that draws at a thing in the game, from a distance and an angle, for
 * `npm run shot` (tools/shot). It only looks (`view`): no rule reads it, and
 * the run steps the same with it or without.
 *
 *   ?shotcam=<target>[,<dist>[,<yaw>[,<pitch>[,<lift>]]]]
 *
 * - `target`: `craft`, `pilot`, `foe` (the first one up), `foe:<n>` (0 the
 *   lead, as core/body/foes lists them), `destroid`, `beacon`,
 *   `building:<id>` or `building:near` (its facade facing the eye), or a
 *   point `x:y:z`.
 * - `dist`: metres from the target to the eye (default 20). 0 puts the eye
 *   at the target, looking along yaw and pitch: the pilot's own eyes, say.
 * - `yaw`: degrees, the way the eye looks on plan: 0 down +z, 90 down +x.
 *   `~<deg>` turns it from the target's own heading instead (the craft's,
 *   the pilot's, a foe's or the Destroid's): `~0` looks the way it faces,
 *   from behind; `~180` looks it in the face.
 * - `pitch`: degrees, the way the eye looks up (+) or down (-). An eye that
 *   looks down at its target sits above it.
 * - `lift`: metres added to the target's height. By default the pilot's eye
 *   height for `pilot`, 40% of the walls for a building, else 0.
 *
 * Engine-free: the parse, and the eye from a target point.
 */
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { ChaseView } from './chase';

export type ShotTarget =
	| { readonly kind: 'craft' }
	| { readonly kind: 'pilot' }
	| { readonly kind: 'foe'; readonly index: number | null }
	| { readonly kind: 'destroid' }
	| { readonly kind: 'beacon' }
	| { readonly kind: 'building'; readonly id: number | 'near' }
	| { readonly kind: 'point'; readonly at: Vec3 };

export interface ShotCam {
	readonly target: ShotTarget;
	readonly dist: number;
	/** Radians, as `yaw` above. */
	readonly yaw: number;
	/** `yaw` is from the target's heading (`~`), not from +z. */
	readonly relative: boolean;
	/** Radians, as `pitch` above. */
	readonly pitch: number;
	/** Metres; null for the target's own default. */
	readonly lift: number | null;
}

export const SHOT_CAM_DEFAULT_DIST = 20;
/** The pilot's eyes over their soles, metres: the `pilot` target's default lift. */
export const PILOT_EYE = 1.6;
/** A building's default lift: this share of its walls' height. */
export const BUILDING_LIFT = 0.4;

const DEG = Math.PI / 180;
const num = (s: string | undefined): number | null => {
	if (s === undefined || s.trim() === '') return null;
	const n = Number(s);
	return Number.isFinite(n) ? n : null;
};

function parseTarget(raw: string): ShotTarget | null {
	const t = raw.trim().toLowerCase();
	if (t === 'craft' || t === 'pilot' || t === 'destroid' || t === 'beacon') return { kind: t };
	if (t === 'foe') return { kind: 'foe', index: null };
	const [head, ...rest] = t.split(':');
	if (head === 'foe' && rest.length === 1) {
		const n = num(rest[0]);
		return n !== null && Number.isInteger(n) && n >= 0 ? { kind: 'foe', index: n } : null;
	}
	if (head === 'building' && rest.length === 1) {
		if (rest[0] === 'near') return { kind: 'building', id: 'near' };
		const n = num(rest[0]);
		return n !== null && Number.isInteger(n) && n >= 0 ? { kind: 'building', id: n } : null;
	}
	const xyz = t.split(':').map(num);
	if (xyz.length === 3 && xyz.every((v) => v !== null)) {
		const [x, y, z] = xyz as number[];
		return { kind: 'point', at: { x: x!, y: y!, z: z! } };
	}
	return null;
}

/** `?shotcam=` as asked, or null when absent or unreadable. */
export function pickShotCam(search: string): ShotCam | null {
	const raw = new URLSearchParams(search).get('shotcam');
	if (!raw) return null;
	const [target, dist, yaw, pitch, lift] = raw.split(',');
	const t = target ? parseTarget(target) : null;
	if (!t) return null;
	const d = num(dist);
	const relative = !!yaw?.trim().startsWith('~');
	return {
		target: t,
		dist: d !== null && d >= 0 ? d : SHOT_CAM_DEFAULT_DIST,
		yaw: (num(relative ? yaw!.trim().slice(1) : yaw) ?? 0) * DEG,
		relative,
		pitch: Math.max(-89, Math.min(89, num(pitch) ?? 0)) * DEG,
		lift: num(lift)
	};
}

/** `cam` with its yaw from +z, given the target's heading (radians, 0 = +z) for a `~` yaw. */
export function absoluteYaw(cam: ShotCam, heading: number | null): ShotCam {
	if (!cam.relative) return cam;
	return { ...cam, yaw: cam.yaw + (heading ?? 0), relative: false };
}

/** The unit vector the eye looks along. */
export function lookOf(cam: Pick<ShotCam, 'yaw' | 'pitch'>): Vec3 {
	const c = Math.cos(cam.pitch);
	return { x: Math.sin(cam.yaw) * c, y: Math.sin(cam.pitch), z: Math.cos(cam.yaw) * c };
}

/** The eye `cam` makes, looking at `at` (already lifted). */
export function shotView(cam: Pick<ShotCam, 'yaw' | 'pitch' | 'dist'>, at: Vec3): ChaseView {
	const f = lookOf(cam);
	const eye =
		cam.dist > 0
			? { x: at.x - f.x * cam.dist, y: at.y - f.y * cam.dist, z: at.z - f.z * cam.dist }
			: at;
	// With the eye on the target, it looks a long way past it: never at itself.
	const target = cam.dist > 0 ? at : { x: at.x + f.x * 10, y: at.y + f.y * 10, z: at.z + f.z * 10 };
	return { eye, target, up: { x: 0, y: 1, z: 0 }, boomOrientation: lookRotation(f) };
}

/** A building's lot and walls, as the facade target reads it. */
export interface Facade {
	readonly lot: {
		readonly x0: number;
		readonly x1: number;
		readonly z0: number;
		readonly z1: number;
	};
	readonly ground: number;
	readonly top: number;
}

/**
 * The point on a building's facade the eye looks at: where a line from the
 * lot's middle back toward the eye leaves the lot, `lift` up its walls
 * (default `BUILDING_LIFT` of them).
 */
export function facadePoint(b: Facade, cam: Pick<ShotCam, 'yaw' | 'lift'>): Vec3 {
	const cx = (b.lot.x0 + b.lot.x1) / 2,
		cz = (b.lot.z0 + b.lot.z1) / 2;
	const hx = (b.lot.x1 - b.lot.x0) / 2,
		hz = (b.lot.z1 - b.lot.z0) / 2;
	// Back toward the eye, on plan.
	const dx = -Math.sin(cam.yaw),
		dz = -Math.cos(cam.yaw);
	const t = Math.min(
		Math.abs(dx) > 1e-9 ? hx / Math.abs(dx) : Infinity,
		Math.abs(dz) > 1e-9 ? hz / Math.abs(dz) : Infinity
	);
	const lift = cam.lift ?? (b.top - b.ground) * BUILDING_LIFT;
	return { x: cx + dx * t, y: b.ground + lift, z: cz + dz * t };
}
