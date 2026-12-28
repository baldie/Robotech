// Every act of the Royal Command Battloid, twenty-four moments of each (#3427): no piece goes through another,
// comes away from its joint or sinks into the ground.
import { beforeAll, describe, expect, it } from 'vitest';
import { royal, wrongs, type Royal } from './royal.checks';
import { ROYAL_ACTS } from './royalMoves';

describe('the Royal Command Battloid', () => {
	let one: Royal;
	beforeAll(async () => {
		one = await royal();
	});
	it.each(ROYAL_ACTS)('%s', (act) => expect(wrongs(one, act, 24)).toEqual([]), 30_000);
});
