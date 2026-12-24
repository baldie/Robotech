/**
 * An enemy's brain (#192): ticks its behaviour tree at a fixed decision rate,
 * staggered across enemies, and holds what it decided until the situation has
 * materially changed. Movement, steering and aiming run every step elsewhere;
 * nothing here runs at 60 Hz except a countdown.
 *
 * Commitment, so it never flip-flops on a near-tie:
 * - a mode change (patrol, engage, flee) from the tree's outer priorities
 *   takes effect at once: losing the player or running for home is not a
 *   matter of taste;
 * - inside the engage branch, a new action replaces the held one only once the
 *   held one has run for `holdMs`, and only if it now scores at least `margin`
 *   better. A boss multiplies both by `bossCommitment`;
 * - an `urgent` action (breaking off, badly hurt) is no near-tie: once the held
 *   one has run its `holdMs`, it needs only the best score, not the margin.
 *   Leaving it again takes the margin as ever, so it does not flip back.
 */
import { EPSILON_MS } from '../math';
import { tick, type Facts, type Mode, type Node } from './tree';
import type { Action, Scores, Situation } from './utility';

export interface BrainTuning {
	/** Decisions per second. */
	readonly hz: number;
	/** Shortest time an engage action is held before another may replace it. */
	readonly holdMs: number;
	/** How much better, 0-1, a challenger must score than the held action. */
	readonly margin: number;
	/** Hold and margin are multiplied by this for a boss. */
	readonly bossCommitment: number;
}

/** Taste call (pacing), a guess not yet seen by David. */
export const defaultBrainTuning: BrainTuning = {
	hz: 10,
	holdMs: 1400,
	margin: 0.15,
	bossCommitment: 2
};

export interface Brain<A extends string = Action> {
	readonly mode: Mode | null;
	readonly action: A | null;
	/** How long the current action has been held. */
	readonly heldMs: number;
	/** Time to the next decision. */
	readonly untilTickMs: number;
	/** The last engage scores, for debugging and for phase 1's training labels. */
	readonly scores: Scores<A> | null;
	/** Decisions taken so far. */
	readonly decisions: number;
}

/**
 * `stagger`, 0-1, offsets this brain's decisions within the decision period,
 * so a group of enemies do not all think on the same step.
 */
export function createBrain<A extends string = Action>(
	stagger: number,
	tuning: BrainTuning = defaultBrainTuning
): Brain<A> {
	return {
		mode: null,
		action: null,
		heldMs: 0,
		untilTickMs: (stagger * 1000) / tuning.hz,
		scores: null,
		decisions: 0
	};
}

/**
 * One simulation step. `sense` is called only on a decision step, so the
 * per-step cost is a subtraction. `facts` go to the tree's conditions.
 * `urgent`: the action, if any, that replaces a held one without the margin.
 */
export function stepBrain<A extends string = Action>(
	brain: Brain<A>,
	dtMs: number,
	sense: () => Situation,
	tree: Node<A>,
	tuning: BrainTuning,
	facts?: Facts,
	urgent?: A
): Brain<A> {
	const period = 1000 / tuning.hz;
	const until = brain.untilTickMs - dtMs;
	const heldMs = brain.heldMs + dtMs;
	if (until > EPSILON_MS) return { ...brain, untilTickMs: until, heldMs };
	const situation = sense();
	const decision = tick(tree, { situation, mode: brain.mode, facts });
	const next = { untilTickMs: until + period, decisions: brain.decisions + 1 };
	if (!decision) return { ...brain, ...next, heldMs };
	const changed = decision.mode !== brain.mode;
	if (changed || brain.action === null || !decision.scores || decision.mode !== 'engage') {
		const same = !changed && decision.action === brain.action;
		return {
			...next,
			mode: decision.mode,
			action: decision.action,
			heldMs: same ? heldMs : 0,
			scores: decision.scores
		};
	}
	const scores = decision.scores;
	const challenger = decision.action;
	const k = situation.can.boss ? tuning.bossCommitment : 1;
	const margin = challenger === urgent ? 0 : tuning.margin * k;
	const switches =
		challenger !== null &&
		challenger !== brain.action &&
		heldMs >= tuning.holdMs * k - EPSILON_MS &&
		scores[challenger] >= scores[brain.action] + margin;
	return {
		...next,
		mode: decision.mode,
		action: switches ? challenger : brain.action,
		heldMs: switches ? 0 : heldMs,
		scores
	};
}
