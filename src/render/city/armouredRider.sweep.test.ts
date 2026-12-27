// Every act of the armoured rider, forty moments of each (#3248): no plate goes through
// another, comes away from its joint or sinks into the ground, and every foot gets there.
import { beforeAll, describe, expect, it } from 'vitest';
import { rider, wrongs, type Rider } from './armouredRider.checks';
import { RIDER_ACTS } from './armouredRiderMoves';

describe('the armoured rider', () => {
	let one: Rider;
	beforeAll(async () => {
		one = await rider();
	});
	it.each(RIDER_ACTS)('%s', (act) => expect(wrongs(one, act, 40)).toEqual([]), 30_000);
});
