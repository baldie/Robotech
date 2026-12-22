/**
 * The only footfall source (#971 S4; #960, #969): a walker's foot came down
 * between two steps, read off its legs' own state, whatever its kind or
 * whatever mind moved it (its rules, a learned net, the song's hold).
 * core/body/report turns each into a `step` or `land` event; nothing else in
 * the game detects a foe's footfall.
 *
 * Engine-free.
 */
import type { Lead, Walker } from '../guide/lead';
import { GAIT } from '../foes/pods';

/** A foot down: a whole stride crossed on its feet, or its soles back on the ground (`speed` m/s down). */
export type Footfall =
	{ readonly kind: 'step' } | { readonly kind: 'land'; readonly speed: number };

/** Its legs alone: a whole stride crossed (`'step'`), or its soles back down (`'land'`); null for none. */
export function strideFall(
	was: Walker | null | undefined,
	now: Walker | null | undefined
): 'step' | 'land' | null {
	if (!was || !now?.grounded) return null;
	if (!was.grounded) return 'land';
	// Either way: backing up (#1150), its stride runs down.
	return Math.floor(now.stride / GAIT.stride) !== Math.floor(was.stride / GAIT.stride)
		? 'step'
		: null;
}

/**
 * `was` to `now`, a fixed step of `stepMs` apart: its footfall, with how fast
 * a landing came down (its fall's speed the step before, else its drop over
 * the step); null for none, or for a foe that does not walk.
 */
export function gaitStep(
	was: Lead | null | undefined,
	now: Lead | null | undefined,
	stepMs: number
): Footfall | null {
	const fall = strideFall(was?.walker, now?.walker);
	if (!fall || !was || !now) return null;
	if (fall === 'step') return { kind: 'step' };
	const vy = was.roam?.velocity.y ?? 0;
	const drop = ((was.position.y - now.position.y) * 1000) / stepMs;
	return { kind: 'land', speed: Math.max(0, -vy, drop) };
}
