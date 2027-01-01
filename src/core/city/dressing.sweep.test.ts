import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { furnishFloor, MAX_BOX_SPOTS } from './furnish';
import { createInteriors } from './interior';
import { dressingClearChecks, pavementChecks } from './dressing.checks';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { cityLayout as gameCity } from './simCity';

// Every floor of the first 40 buildings (#472): the sweep behind
// dressing.test.ts's sample. Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it.
const boxes = (list: readonly { item: string }[]) =>
	list.filter((p) => p.item.startsWith('boxes/')).length;

describe('boxes as set dressing, every floor of 40 buildings (#331)', () => {
	it('leaves no floor a stockroom: at most MAX_BOX_SPOTS boxes, each maybe with one on top', () => {
		// David, 2026-12-09: ground-floor halls held 7 to 17 boxes each.
		const interiors = createInteriors(cityLayout(5));
		const crowded: string[] = [];
		for (let id = 0; id < 40; id++) {
			const inside = interiors.interiorFor(id);
			for (const floor of inside.floors) {
				const n = boxes(furnishFloor(inside, floor, seeded(id * 7 + 1)));
				if (n > MAX_BOX_SPOTS * 2) crowded.push(`${id}/${floor.plan}: ${n}`);
			}
		}
		expect(crowded).toEqual([]);
	});
});

describe('the ways in stay open, six cities (#1045)', () => {
	dressingClearChecks({
		cities: [1, 2, 7, 9, 16, 29].map((seed) => macrossCity(seed)),
		minProps: 20_000
	});
});

describe('shelters and machines on the pavement, eight of the default game’s cities (#4412)', () => {
	pavementChecks(
		[1, 2, 5, 7, 16, 29, 45, 60].map((seed) => gameCity('', seed)),
		1_500
	);
});
