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
	type Blow
} from './felled.checks';
import { hands } from './stepWorld.checks';
import { createWorld, joinWorld, seatOf, stepWorld, withSeat, type World } from './world';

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
