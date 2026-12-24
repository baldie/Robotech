/**
 * The gravity slider (#2848): how hard a mech off its feet and the gun pod's
 * spent brass are pulled down, as a multiple of what ships. 1 is the game as
 * it is.
 *
 * The run holds it (`Run.gravityScale`, core/net/acts `gravity`), so the sim
 * reads it on its own tick and the brass, drawn, reads the same number. It is
 * the player's own, kept on their device; a world with somebody else in it
 * plays at 1 for everybody.
 */
export const GRAVITY = { min: 0.5, max: 3, step: 0.1, base: 1 } as const;

export const GRAVITY_KEY = 'robotech.gravity';

/** Whether `x` is a multiplier the slider can show, as it comes off the wire. */
export const isGravityScale = (x: unknown): x is number =>
	typeof x === 'number' && x >= GRAVITY.min && x <= GRAVITY.max;

/** On the slider's own steps and inside its range; anything else is the base. */
export function gravityScaleOf(x: unknown): number {
	if (typeof x !== 'number' || !Number.isFinite(x)) return GRAVITY.base;
	const n = Math.round(x / GRAVITY.step) * GRAVITY.step;
	// 0.1 has no exact double: 1.0 must come out as 1.
	return Number(Math.max(GRAVITY.min, Math.min(GRAVITY.max, n)).toFixed(1));
}

/** As the menu shows it: `1.0x`. */
export const gravityLabel = (scale: number) => `${scale.toFixed(1)}x`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored; the base for a missing, blocked or corrupt store. */
export function loadGravity(store: Store | null | undefined): number {
	try {
		const raw = store?.getItem(GRAVITY_KEY);
		return raw ? gravityScaleOf(Number(raw)) : GRAVITY.base;
	} catch {
		return GRAVITY.base;
	}
}

/** Never throws: a store that refuses just forgets. */
export function saveGravity(store: Store | null | undefined, scale: number): void {
	try {
		store?.setItem(GRAVITY_KEY, String(scale));
	} catch {
		// It holds for this visit.
	}
}
