/**
 * The only footfall source (#971 S4; #960, #969): a walker's foot came down
 * between two steps, read off its legs' own state, whatever its kind or
 * whatever mind moved it (its rules, a learned net, the song's hold): a
 * walker's legs, or the boss's own feet (#2690, core/foes/bossMoves).
 * core/body/report turns each into a `step` or `land` event; nothing else in
 * the game detects a foe's footfall.
 *
 * Engine-free.
 */
import type { Lead, Walker } from '../guide/lead';
import { BOSS_GAIT } from '../foes/bossGait';
import type { BossMoves } from '../foes/bossMoves';
import { FOOT_STOMP } from '../foes/footStompPose';
import { GAIT } from '../foes/pods';

/** A foot down: a whole stride crossed on its feet, or its soles back on the ground (`speed` m/s down). */
export type Footfall =
	{ readonly kind: 'step' } | { readonly kind: 'land'; readonly speed: number };

/** Whether a foot came down between `was` and `now` metres walked, one each `stride`. Either way: backing up (#1150), it runs down. */
const strode = (was: number, now: number, stride: number) =>
	Math.floor(now / stride) !== Math.floor(was / stride);

/** Its legs alone: a whole stride crossed (`'step'`), or its soles back down (`'land'`); null for none. */
export function strideFall(
	was: Walker | null | undefined,
	now: Walker | null | undefined
): 'step' | 'land' | null {
	if (!was || !now?.grounded) return null;
	if (!was.grounded) return 'land';
	return strode(was.stride, now.stride, GAIT.stride) ? 'step' : null;
}

/**
 * The boss's feet (#2690), which are no `Walker`: her soles down as she comes
 * afoot, and a step each of her own strides (BOSS_GAIT, 7 m), the one her
 * walk is drawn on. The step she takes off on may be a whole stride's too.
 */
export function bossFall(
	was: BossMoves | null | undefined,
	now: BossMoves | null | undefined
): 'step' | 'land' | null {
	if (!was || !now) return null;
	if (was.feet !== 'afoot') return now.feet === 'afoot' ? 'land' : null;
	return strode(was.stride, now.stride, BOSS_GAIT.stride) ? 'step' : null;
}

/**
 * `was` to `now`, a fixed step of `stepMs` apart: its footfall, with how fast
 * a landing came down (its fall's speed the step before, else its drop over
 * the step); null for none, or for a foe that does not walk. The foot it
 * stomps with (#3017, core/foes/footStomp) comes down as a landing does.
 */
export function gaitStep(
	was: Lead | null | undefined,
	now: Lead | null | undefined,
	stepMs: number
): Footfall | null {
	const stomped = now?.stomp?.landedAt;
	if (stomped !== undefined && was?.stomp?.landedAt !== stomped)
		return { kind: 'land', speed: FOOT_STOMP.thud };
	const fall = strideFall(was?.walker, now?.walker) ?? bossFall(was?.boss, now?.boss);
	if (!fall || !was || !now) return null;
	if (fall === 'step') return { kind: 'step' };
	const vy = was.roam?.velocity.y ?? 0;
	const drop = ((was.position.y - now.position.y) * 1000) / stepMs;
	return { kind: 'land', speed: Math.max(0, -vy, drop) };
}
