/**
 * A small deterministic behaviour tree (#192). It decides the shape of what an
 * enemy does — flee, patrol or engage, in priority order — and its `utility`
 * leaf scores the five actions inside the engage branch (utility.ts).
 *
 * Built from plain data and ticked by the brain at its decision rate, never
 * every frame. A tick either succeeds with a decision or fails with null.
 */
import { best, type Action, type Scorer, type Scores, type Situation } from './utility';

export type Mode = 'patrol' | 'engage' | 'flee';

export interface Decision {
	readonly mode: Mode;
	readonly action: Action | null;
	/** The engage branch's scores, for the brain's hysteresis and for debugging. */
	readonly scores: Scores | null;
}

export interface Context {
	readonly situation: Situation;
	/** The mode the enemy is in now, so conditions can hold a band (hysteresis). */
	readonly mode: Mode | null;
	/**
	 * What the outer priorities read beyond the scorer's inputs: mission facts
	 * such as how far the enemy is from home. Not scorer inputs.
	 */
	readonly facts?: Facts | undefined;
}

export type Facts = Readonly<Record<string, number>>;

export type Node =
	| { readonly kind: 'selector'; readonly children: readonly Node[] }
	| { readonly kind: 'sequence'; readonly children: readonly Node[] }
	| { readonly kind: 'condition'; readonly test: (ctx: Context) => boolean }
	| { readonly kind: 'act'; readonly mode: Mode; readonly action: Action | null }
	| { readonly kind: 'utility'; readonly mode: Mode; readonly scorer: Scorer };

/** Succeeds with the first child that succeeds. */
export const selector = (...children: Node[]): Node => ({ kind: 'selector', children });
/** Succeeds with its last child's decision if every child before it succeeds. */
export const sequence = (...children: Node[]): Node => ({ kind: 'sequence', children });
export const condition = (test: (ctx: Context) => boolean): Node => ({ kind: 'condition', test });
export const act = (mode: Mode, action: Action | null): Node => ({ kind: 'act', mode, action });
export const utility = (mode: Mode, scorer: Scorer): Node => ({ kind: 'utility', mode, scorer });

/** A condition's success: it carries no decision of its own. */
const PASS: Decision = { mode: 'patrol', action: null, scores: null };

export function tick(node: Node, ctx: Context): Decision | null {
	switch (node.kind) {
		case 'selector':
			for (const child of node.children) {
				const decision = tick(child, ctx);
				if (decision) return decision;
			}
			return null;
		case 'sequence': {
			let last: Decision | null = PASS;
			for (const child of node.children) {
				last = tick(child, ctx);
				if (!last) return null;
			}
			return last;
		}
		case 'condition':
			return node.test(ctx) ? PASS : null;
		case 'act':
			return { mode: node.mode, action: node.action, scores: null };
		case 'utility': {
			const scores = node.scorer(ctx.situation);
			return { mode: node.mode, action: best(scores), scores };
		}
	}
}
