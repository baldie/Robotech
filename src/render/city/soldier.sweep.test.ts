// Every act of the Invid Soldier, forty moments of each (#3255): no piece goes through
// another, comes away from its joint or sinks into the ground, and every foot gets there.
import { beforeAll, describe, expect, it } from 'vitest';
import { soldier, wrongs, type Soldier } from './soldier.checks';
import { SOLDIER_ACTS } from './soldierMoves';

describe('the Invid Soldier', () => {
	let one: Soldier;
	beforeAll(async () => {
		one = await soldier();
	});
	it.each(SOLDIER_ACTS)('%s', (act) => expect(wrongs(one, act, 40)).toEqual([]), 30_000);
});
