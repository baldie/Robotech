// Multi-seed sweep of #3444's office, exterior stair, Alpha wreck and salvage props.
import { describe, it } from 'vitest';
import {
	checkAlphaOffProps,
	checkCratesOffStair,
	checkSalvageTown,
	walkUpOfficeStair
} from './salvageProps.checks';

const SEEDS = [1, 2, 3, 5, 7, 11, 13, 17, 23, 29, 37, 42];

describe('Earth salvage props and office sweep (#3444)', () => {
	it.each(SEEDS)(
		'keeps every salvage prop, office stair and Alpha clear (seed %i)',
		checkSalvageTown
	);

	// Seeds 1 to 100 by tens, and those up to 1000 that had a tree under the wreck.
	const TENS = Array.from({ length: 10 }, (_, t) =>
		Array.from({ length: 10 }, (_, k) => t * 10 + k + 1)
	);
	const UNDER = [183, 222, 478, 614, 628, 642, 739, 842, 927];
	it.each([...TENS, UNDER].map((seeds) => ({ from: seeds[0], to: seeds.at(-1), seeds })))(
		"lays the wrecked Alpha on none of the town's own props (seeds $from to $to, #3991)",
		({ seeds }) => seeds.forEach(checkAlphaOffProps)
	);

	// Every seed of 0 to 299 where a crate stopped the walk up or pushed the pilot off.
	it.each([19, 55, 71, 74, 108, 114, 177, 190, 237, 238, 249, 259, 260, 268])(
		'leaves the way up the office stair clear of crates (seed %i, #4216)',
		(seed) => {
			walkUpOfficeStair(seed);
			checkCratesOffStair(seed);
		}
	);
});
