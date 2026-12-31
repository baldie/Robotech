// Wherever a run is lost, in every town (#4018): the wreck is on clear ground, walked to and salvaged.
import { expect, it } from 'vitest';
import { checkWrecks } from './lastWreck.checks';

const GRID = Array.from({ length: 17 * 11 }, (_, k): [number, number] => [
	((k % 17) - 8) * 43 + 3,
	(Math.floor(k / 17) - 5) * 61 + 7
]);

it.each([1, 2, 3, 5, 8, 42])(
	'seed %i: is had wherever it is',
	(seed) => {
		expect(checkWrecks(seed, GRID)).toEqual([]);
	},
	300_000
);
