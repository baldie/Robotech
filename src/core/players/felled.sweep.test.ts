// More of who a building coming down hurts in a shared world (#3033, #3354): the missile, the
// barrage, and those upstairs in it. `felled.test.ts` is the sample.
import { describe, expect, it } from 'vitest';
import {
	alone,
	BLOWS,
	either,
	FALLS,
	flown,
	inside,
	LANDS,
	lost,
	standing,
	thrownBy,
	under,
	upstairs
} from './felled.checks';
import { seatOf, withSeat, type World } from './world';

describe('a building comes down on players of a shared world (#3033)', () => {
	it('one a teammate’s missile brings down spares them', () => {
		const blows = [{ by: 'ben', on: 3, said: BLOWS.missile }];
		expect(either(under, flown, blows)).toEqual([[], []]);
	});

	it('...and upstairs in it they ride it down to the rubble alive', () => {
		const blows = [{ by: 'ben', on: 3, said: BLOWS.missile }];
		expect(either(upstairs, flown, blows, { seconds: LANDS })).toEqual([[], []]);
	});

	it('one they brought down themselves, and then went into, does not, whoever is stepped first', () => {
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
		'one the %s brings down harms everybody under it, whoever is stepped first',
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

describe('a building they threw a foe into comes down on them (#3354)', () => {
	it('a player alone, on the ground floor, the barrage finishing it', () =>
		alone('barrage', 0.1, FALLS));

	it.each(['foe', 'barrage'] as const)('a player alone, 24 m up, the %s finishing it', (kind) =>
		alone(kind, 24.1, LANDS)
	);

	it('in a shared world, the throw finishing it: a teammate upstairs rides it down alive', () => {
		const blows = [{ by: null, on: 3, said: thrownBy('ada') }];
		expect(lost({ ada: flown(), ben: upstairs() }, blows, { seconds: LANDS })).toEqual([]);
	});
});
