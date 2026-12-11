import { describe } from 'vitest';
import { interiorFor } from './interior';
import { cityLayout } from './layout';
import { stairwellChecks } from './stairwell.checks';

// Every building of seed 1, with the avenue (#664) and without (#680): the
// exhaustive sweep behind stairwell.test.ts's picks. Slow, so not in ci:fast.
for (const avenue of [true, false]) {
	const city = cityLayout(1, { avenue });
	describe(`the stairwell and the walls round it, every building (avenue ${avenue ? 'on' : 'off'})`, () => {
		stairwellChecks(
			city.buildings.map((_, id) => interiorFor(city, id)),
			1
		);
	});
}
