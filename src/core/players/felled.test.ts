/**
 * Who a building coming down hurts in a shared world (#3033; multiplayer spec
 * section 7.4): one a player brings down, no other player under it; one a foe
 * or the beacon's barrage brings down, everybody. On a real city.
 * The missile's, the barrage's and the upstairs cases are `felled.sweep.test.ts`'s.
 */
import { describe, expect, it } from 'vitest';
import {
	alone,
	BLOWS,
	either,
	FALLS,
	flown,
	goesIn,
	HURT,
	inside,
	lost,
	standing,
	thrownBy,
	under
} from './felled.checks';
import { seatOf, SOLO, withSeat, type World } from './world';

describe('a building comes down on players of a shared world (#3033)', () => {
	it('one a teammate’s round brings down spares them', () => {
		const blows = [{ by: 'ben', on: 3, said: BLOWS.round }];
		expect(either(under, flown, blows)).toEqual([[], []]);
	});

	it('one they brought down themselves, and then went into, does not', () => {
		const blows = [{ by: 'ada', on: 3, said: BLOWS.missile }];
		const between = (world: World, t: number): World => {
			if (t !== 10) return world;
			const run = seatOf(world, 'ada');
			const { foot } = under();
			return withSeat(world, 'ada', { ...run, foot, footBefore: foot });
		};
		expect(lost({ ada: flown(), ben: under() }, blows, { between })).toEqual(['ada']);
	});

	it('one a foe brings down harms everybody under it', () => {
		const blows = [{ by: null, on: 3, said: BLOWS.foe }];
		expect(lost({ ada: under(), ben: under() }, blows)).toEqual(['ada', 'ben']);
	});
});

describe('a building they threw a foe into comes down on them (#3354)', () => {
	it('a player alone, on the ground floor, a foe finishing it', () => alone('foe', 0.1, FALLS));

	it('a player alone whose throw is what finishes it', () => {
		const blows = [{ by: null, on: 3, said: thrownBy(SOLO) }];
		expect(lost({ [SOLO]: flown() }, blows, { between: goesIn(SOLO) })).toEqual([SOLO]);
	});

	it('in a shared world, the throw finishing it: the thrower, and no teammate', () => {
		// The thrower first: a slam told in the step of one on foot marks no building.
		const blows = [{ by: null, on: 3, said: thrownBy('ada') }];
		const between = goesIn('ada');
		expect(lost({ ada: flown(), ben: under() }, blows, { between })).toEqual(['ada']);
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
