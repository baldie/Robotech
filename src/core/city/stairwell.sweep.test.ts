import { describe } from 'vitest';
import { interiorFor } from './interior';
import { cityLayout } from './layout';
import { stairwellChecks } from './stairwell.checks';

// Every building of seed 1, with the avenue (#664) and without (#680): the
// exhaustive sweep behind stairwell.test.ts's picks. Slow, so not in ci:fast.
// Cut into chunks so no one test nears Vitest's 30 s timeout (#709). Nothing
// is built at load (#506): each layout is made once, by its first chunk, and
// each chunk's interiors by that chunk's first test.
const CHUNK = 25;

for (const avenue of [true, false]) {
	let city: ReturnType<typeof cityLayout> | undefined;
	const layout = () => (city ??= cityLayout(1, { avenue }));
	// The building count differs by layout and is only known once built, so the
	// chunks are registered for the larger (783) with the rest empty.
	const chunks = Math.ceil(783 / CHUNK);
	for (let c = 0; c < chunks; c++) {
		describe(`the stairwell and the walls round it, every building (avenue ${avenue ? 'on' : 'off'}), buildings ${c * CHUNK}+`, () => {
			stairwellChecks(
				() => {
					const l = layout();
					const ids = l.buildings.map((_, id) => id).slice(c * CHUNK, (c + 1) * CHUNK);
					return ids.map((id) => interiorFor(l, id));
				},
				1,
				{ requireLifts: false }
			);
		});
	}
}
