// Most of a town broken, a bit at a time, every map of it held to one made from nothing (#4470).
import { describe, it } from 'vitest';
import { breakUp } from './mapsAgain.checks';

describe('the maps of a town as most of it breaks (#4470)', () => {
	it.each([5, 11, 42])(
		'are as ones made from nothing (seed %i)',
		(seed) => breakUp(seed, 60, 30, 8),
		240_000
	);
});
