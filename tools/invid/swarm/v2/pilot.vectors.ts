/**
 * The vectors the pilot plays (#4067, ./pilot.md): the hand-set one, each of the twelve weights at
 * either end of its range with the rest as they are, and a few that go all one way. All of them
 * are legal: a search could come to any.
 */
import {
	CARES,
	CURIOUS_RANGES,
	CURIOUS_REFERENCE,
	type Care,
	type Curious
} from '../../../../src/core/earth/colony/curiosity';
import {
	RANGES,
	REFERENCE,
	TERMS,
	type Instincts,
	type Term
} from '../../../../src/core/earth/instincts';
import { HANDSET, type Weights } from './trial.play';

/** A weight by its table and its name. */
export type Param = `curious.${Care}` | `table.${Term}`;
export const PARAMS: readonly Param[] = [
	...CARES.map((c) => `curious.${c}` as const),
	...TERMS.map((t) => `table.${t}` as const)
];
export const END_NAMES = ['least', 'most'] as const;
export type End = (typeof END_NAMES)[number];

const withCurious = (id: string, more: Partial<Curious>): Weights => ({
	table: REFERENCE,
	curious: { ...CURIOUS_REFERENCE, id, weights: { ...CURIOUS_REFERENCE.weights, ...more } }
});
const withTable = (id: string, more: Partial<Instincts>): Weights => ({
	table: { ...REFERENCE, id, weights: { ...REFERENCE.weights, ...more } },
	curious: CURIOUS_REFERENCE
});

/** The hand-set vector with `param` at one end of its range. */
export function atEnd(param: Param, end: End): Weights {
	const [table, name] = param.split('.') as ['curious' | 'table', string];
	const id = `${param}-${end}`;
	return table === 'curious'
		? withCurious(id, { [name]: CURIOUS_RANGES[name as Care][end] })
		: withTable(id, { [name]: RANGES[name as Term][end] });
}
export const endOf = (param: Param, end: End) => `${param}:${end}`;

const none = { glance: 0, probe: 0, stretch: 0, alarm: 0, habit: 0, company: 0 };
/** All one way. */
export const EXTREMES = {
	/** Never looks up from what it is at. */
	indifferent: withCurious('indifferent', { ...none, habit: 1 }),
	/** Goes to see whatever there is, however far. */
	bold: withCurious('bold', { ...none, probe: 1 }),
	/** Only ever looks. */
	gazer: withCurious('gazer', { ...none, glance: 1 }),
	/** Backs off from what is near, and else carries on. */
	wary: withCurious('wary', { ...none, alarm: 2 }),
	/** Goes by the others as much as it may, in every choice. */
	follower: {
		...withCurious('follower', { company: 2, habit: 0.1 }),
		table: withTable('follower', { crowd: 0, alignment: 2, tending: 0.1 }).table
	}
} as const satisfies Record<string, Weights>;
export type ExtremeName = keyof typeof EXTREMES;

export const VECTORS: ReadonlyMap<string, Weights> = new Map<string, Weights>([
	['reference', HANDSET],
	...PARAMS.flatMap((p) => END_NAMES.map((e) => [endOf(p, e), atEnd(p, e)] as const)),
	...Object.entries(EXTREMES)
]);
