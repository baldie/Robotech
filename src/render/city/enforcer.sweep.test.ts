// Every act of the Enforcer, forty moments of each (#3247): no piece goes through another,
// comes away from its joint or sinks into the ground.
import { beforeAll, describe, expect, it } from 'vitest';
import { enforcer, wrongs, type Enforcer } from './enforcer.checks';
import { ENFORCER_ACTS } from './enforcerMoves';

describe('the Enforcer', () => {
	let one: Enforcer;
	beforeAll(async () => {
		one = await enforcer();
	});
	it.each(ENFORCER_ACTS)('%s', (act) => expect(wrongs(one, act, 40)).toEqual([]), 30_000);
});
