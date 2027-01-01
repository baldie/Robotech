// Every roof of a town with two Scouts after somebody on it: none hangs in the air (#4346). Its sample is flyApart.test.ts.
import { expect, it } from 'vitest';
import { longestUp, roofHunt, together, twoOf } from './flyApart.checks';
import { townOf } from './scout.checks';
import { FLY } from './scoutFly';

it.each([5, 1, 42])('two Scouts always come down, whichever roof it is (seed %i)', (seed) => {
	const town = townOf(seed);
	const hung: string[] = [];
	let tried = 0;
	town.sim.layout.buildings.forEach((_, id) => {
		for (const side of [0, 1, 2, 3]) {
			const hunt = roofHunt(town, id, side);
			if (!hunt) continue;
			tried++;
			const ms = longestUp(together(twoOf(town, hunt.from), town, 30, hunt.p));
			if (ms > FLY.longestMs + 4000) hung.push(`house ${id}, side ${side}: ${Math.round(ms)} ms`);
		}
	});
	expect(tried).toBeGreaterThan(100);
	expect(hung).toEqual([]);
});
