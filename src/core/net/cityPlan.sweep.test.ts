// Every kind of city's plan crosses to the server's thread (#2768): the switches that change
// what is laid out, on several seeds. The sample is cityPlan.test.ts.
import { describe, expect, it } from 'vitest';
import { cityPlan, citySim } from '../city/simCity';
import { data } from './cityRules.checks';

const SWITCHES = [
	'',
	'atrium=off&hulledge=off&tunnel=off',
	'slantroof=old&landmarks=off&bakedcollision=off',
	'prefabdoors=open',
	'deadends=on&roads=grid&signband=off',
	'glassfix=off&tvs=off',
	'depot=shed',
	'repair=off&drive=off'
];

describe('a city’s plan is plain data, whatever is switched (#2768)', () => {
	it.each(SWITCHES.map((search, i) => [search, 3 + i] as const))(
		"'%s', seed %i: the copy stands the same city",
		(search, seed) => {
			for (const lowPower of [true, false]) {
				const plan = cityPlan(search, seed, { lowPower });
				const crossed = structuredClone(plan);
				expect(crossed).toEqual(plan);
				const options = { lowPower, graze: data().graze };
				const here = citySim(search, seed, options, plan);
				const there = citySim(search, seed, options, crossed);
				expect(there.proxies).toEqual(here.proxies);
				expect(there.stores).toEqual(here.stores);
				expect(there.checkpointPieces).toEqual(here.checkpointPieces);
				expect(there.spawn).toEqual(here.spawn);
			}
		}
	);
});
