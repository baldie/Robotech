// Every act of the Shock Trooper, forty moments of each, guns on and guns off (#3246): no
// piece goes through another, comes away from its joint or sinks into the ground.
import { beforeAll, describe, expect, it } from 'vitest';
import { trooper, trooperFile, wrongs, type Trooper } from './shockTrooper.checks';
import { actsOf } from './shockTrooperMoves';

describe.each([true, false])('the Shock Trooper, guns %s', (guns) => {
	let one: Trooper;
	beforeAll(async () => {
		const { scene, file } = await trooperFile();
		one = trooper(scene, file, guns);
	});
	it.each(actsOf(guns))('%s', (act) => expect(wrongs(one, act, 40)).toEqual([]), 30_000);
});
