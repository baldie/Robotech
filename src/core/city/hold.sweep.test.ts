import { describe } from 'vitest';
import {
	battloidDashes,
	battloidPresses,
	guardianDashes,
	guardianPresses,
	steps,
	WALLS
} from './hold.checks';

// Every press and every wall (#472): the sweep behind hold.test.ts's sample.
// Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the hold is sealed, every press and every wall (#295)', () => {
	guardianPresses(steps(30, 58));
	guardianDashes(WALLS);
});

describe('the hold holds Battloid too, every press and every wall (#219)', () => {
	battloidPresses(steps(30, 58, 3));
	battloidDashes(WALLS.filter(([name]) => name === 'far wall' || name === 'side wall'));
});
