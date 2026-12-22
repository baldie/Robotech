/**
 * Utility scoring for enemy decisions (#192, phase 0). The behaviour tree
 * (tree.ts) decides the shape — patrol, flee or engage — and inside the
 * engage branch every one of the five actions is scored 0-1 here, from
 * response curves over what the enemy can sense. The best score wins, subject
 * to the brain's commitment (brain.ts).
 *
 * The seam for the later phases is `Scorer`: a function from a `Situation` to
 * `Scores`. Phase 1's distilled net (#193) and phase 2's opt-in LLM (#194)
 * are other scorers for the same five actions and the same inputs, and this
 * one is their teacher and their fallback.
 *
 * Engine-free and deterministic: no clock, no randomness.
 */
import { clamp } from '../math';

/** The five tactical actions. The order is fixed: it breaks exact ties. */
export const ACTIONS = ['approach', 'flank', 'retreat', 'attack', 'cover'] as const;
export type Action = (typeof ACTIONS)[number];

/** Every action's score. `A` is a table's own actions: the five by default, the city's (#411) another. */
export type Scores<A extends string = Action> = Readonly<Record<A, number>>;

/** What an enemy can do. The same five actions mean different things for each. */
export interface Capabilities {
	readonly thrusters: boolean;
	readonly flying: boolean;
	/** A boss commits harder (brain.ts). */
	readonly boss: boolean;
}

/**
 * Everything a scorer reads, sensed once per decision. Phase 1's net takes the
 * same record as its feature vector, so keep it flat and numeric.
 */
export interface Situation {
	/** Metres to the player. */
	readonly distance: number;
	/** How squarely and how closely the player is aiming at the enemy, 0-1. */
	readonly threat: number;
	/** 0-1. */
	readonly health: number;
	/** 0-1. */
	readonly ammo: number;
	/** Friendly enemies close enough to matter. */
	readonly allies: number;
	/** How close cover is, 0 (none in reach) to 1 (right there). */
	readonly cover: number;
	/** The player's health, 0-1: their shield (#227), so an enemy presses one who is weak. */
	readonly foe: number;
	/**
	 * The city intruder's (#411); 0 where absent. `armed`: the player is in a
	 * Veritech, 1, or on foot, 0. `exposed`: a pilot on foot out in the open,
	 * 1, or under a roof or in the machine, 0. `whim`: its mood, 0-1, drifting
	 * slowly, so what it does "sometimes" is a curve like any other.
	 * `spotted` (#585): it has you, 1 (its eyes found you, #449, and it has
	 * not lost you since), or it does not, 0: whichever you are in, so a
	 * spotted Veritech is fought like a spotted pilot.
	 */
	readonly armed?: number;
	readonly exposed?: number;
	readonly whim?: number;
	readonly spotted?: number;
	readonly can: Capabilities;
}

export type Input = Exclude<keyof Situation, 'can'>;

export type Curve =
	/** Linear from 0 at `from` to 1 at `to`, clamped. `from > to` runs it backwards. */
	| { readonly kind: 'ramp'; readonly from: number; readonly to: number }
	/** 0 at `low`, 1 at `peak`, 0 again at `high`, linear between. */
	| { readonly kind: 'bell'; readonly low: number; readonly peak: number; readonly high: number };

export function curve(c: Curve, x: number): number {
	if (c.kind === 'ramp') return clamp((x - c.from) / (c.to - c.from), 0, 1);
	if (x <= c.low || x >= c.high) return 0;
	return x <= c.peak ? (x - c.low) / (c.peak - c.low) : (c.high - x) / (c.high - c.peak);
}

export interface Consideration {
	readonly input: Input;
	readonly curve: Curve;
}

/**
 * One action's rule: its weight times the product of its considerations. With
 * `needs`, an enemy without that capability scores it at `without` times as much.
 * With `or`, a second clause scored the same way, and the rule takes the better
 * of the two: a product can only hold an action back, so a reason that should
 * override the others ("the player is weak: press") needs a clause of its own.
 */
export interface Rule {
	readonly weight: number;
	readonly considerations: readonly Consideration[];
	readonly needs?: { readonly capability: keyof Capabilities; readonly without: number };
	readonly or?: Rule;
}

/** The behaviour examples: one rule per action. Data, so a designer edits it, not code. */
export type Behaviour<A extends string = Action> = Readonly<Record<A, Rule>>;

export type Scorer<A extends string = Action> = (situation: Situation) => Scores<A>;

export function scoreRule(rule: Rule, s: Situation): number {
	let score = rule.weight;
	for (const c of rule.considerations) score *= curve(c.curve, s[c.input] ?? 0);
	if (rule.needs && !s.can[rule.needs.capability]) score *= rule.needs.without;
	if (rule.or) score = Math.max(score, scoreRule(rule.or, s));
	return clamp(score, 0, 1);
}

export function scoreActions(behaviour: Behaviour, s: Situation): Scores {
	return {
		approach: scoreRule(behaviour.approach, s),
		flank: scoreRule(behaviour.flank, s),
		retreat: scoreRule(behaviour.retreat, s),
		attack: scoreRule(behaviour.attack, s),
		cover: scoreRule(behaviour.cover, s)
	};
}

/** Any table's scores, in the order of `actions` (the city's, #411). */
export function scoreTable<A extends string>(
	behaviour: Behaviour<A>,
	actions: readonly A[],
	s: Situation
): Scores<A> {
	const scores = {} as Record<A, number>;
	for (const action of actions) scores[action] = scoreRule(behaviour[action], s);
	return scores;
}

/** The best-scoring action; an exact tie goes to the earlier one in ACTIONS. */
export function best(scores: Scores): Action {
	return bestOf(scores, ACTIONS);
}

/** The best-scoring of `actions`; an exact tie goes to the earlier one. */
export function bestOf<A extends string>(scores: Scores<A>, actions: readonly A[]): A {
	let top = actions[0]!;
	for (const action of actions) if (scores[action] > scores[top]) top = action;
	return top;
}
