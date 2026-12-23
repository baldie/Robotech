/**
 * The high score (#1589): a function of the run's kills, how tough the foes
 * brought down were, and the sim clock, so the same run always scores the
 * same. Read once, from the run over (core/run `RunOver`).
 *
 *     score = kills × 1000 + bonus,  bonus = ⌊999 × (toughness + pace) / 2⌋
 *
 * - toughness: the foes' mean hits to kill (`worth / kills`) over a leader's,
 *   0.1 for all grunts, 1 for all leaders;
 * - pace: 1 / (1 + ms per kill / `paceMs`), falling with the time each kill took.
 *
 * The bonus is always under 1000, so one more kill beats any bonus: more
 * enemies always beats fewer. With equal kills, the faster run has the higher
 * pace, and the tougher foes the higher toughness. Taste call (pacing): a
 * guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';

/** What the score is made of, from the run over. */
export interface ScoreInputs {
	readonly kills: number;
	/** The foes brought down, each its hits to kill (`Health.max` before its shield is carved out), summed. */
	readonly worth: number;
	/** The run's sim clock at the end, ms. */
	readonly ms: number;
}

export const SCORE = {
	/** Each kill; the bonus stays under it. */
	perKill: 1000,
	/** The toughest foe's hits to kill: toughness 1. */
	toughest: TIERS.leader,
	/** Ms per kill at which pace is a half. */
	paceMs: 20_000
} as const;

export function scoreOf({ kills, worth, ms }: ScoreInputs): number {
	if (!(kills > 0)) return 0;
	const n = Math.floor(kills);
	const toughness = clamp01(worth / (n * SCORE.toughest));
	const perKill = Math.max(0, Number.isFinite(ms) ? ms : 0) / n;
	const pace = 1 / (1 + perKill / SCORE.paceMs);
	// (toughness + pace) / 2 < 1, as pace < 1: the bonus is at most 998.
	const bonus = Math.floor((SCORE.perKill - 1) * ((toughness + pace) / 2));
	return n * SCORE.perKill + Math.min(SCORE.perKill - 1, bonus);
}

function clamp01(x: number): number {
	return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}
