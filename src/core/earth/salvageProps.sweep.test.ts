// Multi-seed sweep of #3444's office, exterior stair, Alpha wreck and salvage props.
import { describe, it } from 'vitest';
import { checkSalvageTown } from './salvageProps.checks';

const SEEDS = [1, 2, 3, 5, 7, 11, 13, 17, 23, 29, 37, 42];

describe('Earth salvage props and office sweep (#3444)', () => {
	it.each(SEEDS)(
		'keeps every salvage prop, office stair and Alpha clear (seed %i)',
		checkSalvageTown
	);
});
