import type { Quat } from '../flight/model';

/**
 * Who rolls on screen when the fighter rolls (#75). `world`: the chase camera
 * banks with the fighter, so the horizon, stars and SDF-1 turn while the model
 * only leans a little toward the input. `model`: the camera stays level and the
 * airframe turns under it, as before #75.
 */
export type RollMode = 'world' | 'model';

export interface RollLook {
	mode: RollMode;
	/** The model's extra lean toward a held roll, in degrees. Zero when the model rolls. */
	leanDeg: number;
}

/** The guess that ships until David answers the card on #75. */
export const DEFAULT_ROLL: RollLook = { mode: 'world', leanDeg: 10 };
const MAX_LEAN_DEG = 45;

/** Reads `roll=world|model` and `lean=<degrees>` from a URL query string. */
export function pickRoll(search: string, defaults: RollLook = DEFAULT_ROLL): RollLook {
	const query = new URLSearchParams(search);
	const raw = query.get('roll')?.trim().toLowerCase();
	const mode: RollMode = raw === 'model' || raw === 'world' ? raw : defaults.mode;
	if (mode === 'model') return { mode, leanDeg: 0 };
	const lean = Number.parseFloat(query.get('lean') ?? '');
	return {
		mode,
		leanDeg: Number.isFinite(lean) ? Math.max(0, Math.min(MAX_LEAN_DEG, lean)) : defaults.leanDeg
	};
}

/** How fast the lean follows the stick, in seconds. Taste call. */
const LEAN_RESPONSE = 0.12;

/**
 * Eases the model's lean toward the held roll. The lean is a body-Z angle in
 * radians with the flight model's sign: holding roll +1 turns the craft by a
 * negative angle about its nose (arcade.ts), so it leans to -maxLean.
 */
export function stepLean(lean: number, roll: number, dtMs: number, maxLean: number): number {
	const target = -roll * maxLean;
	return target + (lean - target) * Math.exp(-dtMs / (LEAN_RESPONSE * 1000));
}

/** The orientation to draw: the sim's own, turned by the lean about the craft's nose. */
export function leanOrientation(q: Quat, lean: number): Quat {
	if (lean === 0) return q;
	const s = Math.sin(lean / 2);
	const c = Math.cos(lean / 2);
	// q * (0, 0, s, c): the lean is in body space, so it multiplies on the right.
	return {
		x: q.x * c + q.y * s,
		y: q.y * c - q.x * s,
		z: q.z * c + q.w * s,
		w: q.w * c - q.z * s
	};
}
