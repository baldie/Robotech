/**
 * Who a building coming down hurts in a shared world (#3033; multiplayer spec
 * section 7.4): one a player brings down, no other player under it; one a foe
 * or the beacon's barrage brings down, everybody. On a real city.
 */
import { describe, expect, it } from 'vitest';
import type { Run } from '../run';
import {
	BLOCK,
	BLOWS,
	FALLS,
	flown,
	inside,
	LANDS,
	standing,
	struck,
	thrownBy,
	type Blow
} from './felled.checks';
import { hands } from './stepWorld.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld, withSeat, type World } from './world';

interface Play {
	readonly seconds?: number;
	/** The world before each tick. */
	readonly between?: (world: World, tick: number) => World;
}

/** Everybody lost `seconds` after it is finished, `runs` stepped in that order. */
function lost(
	runs: Readonly<Record<string, Run>>,
	blows: readonly Blow[],
	{ seconds = FALLS, between = (w) => w }: Play = {}
): string[] {
	const rules = struck(blows);
	const [first, ...rest] = Object.entries(runs);
	let world = rest.reduce(
		(w, [id, run]) => joinWorld(w, id, run),
		createWorld(first![1], first![0])
	);
	const inputs = Object.fromEntries(Object.keys(runs).map((id) => [id, hands()]));
	const gone = new Set<string>();
	for (let t = 0; t < 6 + seconds * 60; t++) {
		world = stepWorld(between(world, t), inputs, rules).world;
		for (const [id, p] of Object.entries(world.players)) if (p.mia) gone.add(id);
	}
	expect(world.ruins!.buildings.hurt[BLOCK]!.fallAt, 'it came down').toBeDefined();
	return [...gone].sort();
}
/** The same, whoever of the two is stepped first. */
const either = (ada: () => Run, ben: () => Run, blows: readonly Blow[], how?: Play) => [
	lost({ ada: ada(), ben: ben() }, blows, how),
	lost({ ben: ben(), ada: ada() }, blows, how)
];

const under = () => standing(inside());
/** Over eight storeys up: further than a fall anyone lives through. */
const upstairs = () => standing(inside(24.1));

describe('a building comes down on players of a shared world (#3033)', () => {
	it.each(['round', 'missile'] as const)('one a teammate’s %s brings down spares them', (kind) => {
		const blows = [{ by: 'ben', on: 3, said: BLOWS[kind] }];
		expect(either(under, flown, blows)).toEqual([[], []]);
	});

	it('...and upstairs in it they ride it down to the rubble alive', () => {
		const blows = [{ by: 'ben', on: 3, said: BLOWS.missile }];
		expect(either(upstairs, flown, blows, { seconds: LANDS })).toEqual([[], []]);
	});

	it('one they brought down themselves, and then went into, does not', () => {
		const blows = [{ by: 'ada', on: 3, said: BLOWS.missile }];
		const between = (world: World, t: number): World => {
			if (t !== 10) return world;
			const run = seatOf(world, 'ada');
			const { foot } = under();
			return withSeat(world, 'ada', { ...run, foot, footBefore: foot });
		};
		const both = [
			lost({ ada: flown(), ben: under() }, blows, { between }),
			lost({ ben: under(), ada: flown() }, blows, { between })
		];
		expect(both).toEqual([['ada'], ['ada']]);
	});

	it.each(['foe', 'barrage'] as const)(
		'one the %s brings down harms everybody under it',
		(kind) => {
			const blows = [{ by: null, on: 3, said: BLOWS[kind] }];
			expect(either(under, under, blows)).toEqual([
				['ada', 'ben'],
				['ada', 'ben']
			]);
		}
	);

	it('whoever strikes the finishing blow brings it down, whatever hit it before', () => {
		const sturdy = () => standing(inside(), 20);
		const foe = { by: null, said: BLOWS.foe };
		const ben = { by: 'ben', said: BLOWS.round };
		// A foe's shell takes 22 of its 20; a round of ben's an eighth of one.
		expect(
			either(sturdy, () => flown(20), [
				{ ...ben, on: 3 },
				{ ...foe, on: 5 }
			])
		).toEqual([['ada'], ['ada']]);
		const nearly = () => standing(inside(), 22.05);
		const first = either(nearly, () => flown(22.05), [
			{ ...foe, on: 3 },
			{ ...ben, on: 5 }
		]);
		expect(first).toEqual([[], []]);
	});
});

/** `id` out of their Veritech and into the building, `up` metres over its floor, on tick 10. */
const goesIn =
	(id: string, up = 0.1) =>
	(world: World, t: number): World => {
		if (t !== 10) return world;
		const { foot } = standing(inside(up));
		return withSeat(world, id, { ...seatOf(world, id), foot, footBefore: foot });
	};

/** Hurt enough that a slam (12) leaves it up, and a shell or the barrage after it does not. */
const HURT = 20;

describe('a building they threw a foe into comes down on them (#3354)', () => {
	const storeys = [
		['on the ground floor', 0.1, FALLS],
		['24 m up', 24.1, LANDS]
	] as const;
	const cases = (['foe', 'barrage'] as const).flatMap((kind) =>
		storeys.map(([where, up, seconds]) => ({ kind, where, up, seconds }))
	);

	it.each(cases)('a player alone, $where, the $kind finishing it', ({ kind, up, seconds }) => {
		const how = { seconds, between: goesIn(SOLO, up) };
		const finish = { by: null, on: 14, said: BLOWS[kind] };
		const alone = (blows: readonly Blow[]) => lost({ [SOLO]: flown(HURT) }, blows, how);
		expect(alone([finish]), 'with no throw').toEqual([SOLO]);
		expect(alone([{ by: null, on: 3, said: thrownBy(SOLO) }, finish])).toEqual([SOLO]);
	});

	it('a player alone whose throw is what finishes it', () => {
		const blows = [{ by: null, on: 3, said: thrownBy(SOLO) }];
		expect(lost({ [SOLO]: flown() }, blows, { between: goesIn(SOLO) })).toEqual([SOLO]);
	});

	it('in a shared world, the throw finishing it: the thrower, and no teammate', () => {
		// The thrower first: a slam told in the step of one on foot marks no building.
		const blows = [{ by: null, on: 3, said: thrownBy('ada') }];
		const between = goesIn('ada');
		expect(lost({ ada: flown(), ben: under() }, blows, { between })).toEqual(['ada']);
		// Upstairs, a teammate rides it down alive.
		expect(lost({ ada: flown(), ben: upstairs() }, blows, { seconds: LANDS })).toEqual([]);
	});

	it('in a shared world, a foe finishing it after the throw: everybody', () => {
		const blows = [
			{ by: null, on: 3, said: thrownBy('ada') },
			{ by: null, on: 14, said: BLOWS.foe }
		];
		const runs = { ada: flown(HURT), ben: standing(inside(), HURT) };
		expect(lost(runs, blows, { between: goesIn('ada') })).toEqual(['ada', 'ben']);
	});
});
