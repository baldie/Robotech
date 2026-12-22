/**
 * A small deterministic behaviour tree (#192). It decides the shape of what an
 * enemy does — flee, patrol or engage, in priority order — and its `utility`
 * leaf scores the five actions inside the engage branch (utility.ts).
 *
 * Built from plain data and ticked by the brain at its decision rate, never
 * every frame. A tick either succeeds with a decision or fails with null.
 */
import { best, bestOf, type Action, type Scorer, type Scores, type Situation } from './utility';

export type Mode = 'patrol' | 'engage' | 'flee';

export interface Decision<A extends string = Action> {
	readonly mode: Mode;
	readonly action: A | null;
	/** The engage branch's scores, for the brain's hysteresis and for debugging. */
	readonly scores: Scores<A> | null;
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

export type Node<A extends string = Action> =
	| { readonly kind: 'selector'; readonly children: readonly Node<A>[] }
	| { readonly kind: 'sequence'; readonly children: readonly Node<A>[] }
	| { readonly kind: 'condition'; readonly test: (ctx: Context) => boolean }
	| { readonly kind: 'act'; readonly mode: Mode; readonly action: A | null }
	| {
			readonly kind: 'utility';
			readonly mode: Mode;
			readonly scorer: Scorer<A>;
			/** The scorer's actions, in tie-break order; the five when absent. */
			readonly actions?: readonly A[];
	  };

/** Succeeds with the first child that succeeds. */
export const selector = (...children: Node[]): Node => ({ kind: 'selector', children });
/** Succeeds with its last child's decision if every child before it succeeds. */
export const sequence = (...children: Node[]): Node => ({ kind: 'sequence', children });
export const condition = (test: (ctx: Context) => boolean): Node => ({ kind: 'condition', test });
export const act = (mode: Mode, action: Action | null): Node => ({ kind: 'act', mode, action });
export const utility = (mode: Mode, scorer: Scorer): Node => ({ kind: 'utility', mode, scorer });

/** A condition's success: it carries no decision of its own. */
const PASS = { mode: 'patrol', action: null, scores: null } as const;

export function tick<A extends string = Action>(node: Node<A>, ctx: Context): Decision<A> | null {
	switch (node.kind) {
		case 'selector':
			for (const child of node.children) {
				const decision = tick(child, ctx);
				if (decision) return decision;
			}
			return null;
		case 'sequence': {
			let last: Decision<A> | null = PASS;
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
			const action = node.actions
				? bestOf(scores, node.actions)
				: (best(scores as unknown as Scores) as unknown as A);
			return { mode: node.mode, action, scores };
		}
	}
}
