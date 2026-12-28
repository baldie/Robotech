// The Shock Trooper in a run of towns (#3425): through nothing hard, never close and never unwarned.
import { expect, it } from 'vitest';
import { hunted } from './trooperTowns.checks';

it.each([1, 2, 3, 7, 9, 12, 21, 29, 42, 77])(
	'comes up through soft ground alone, warned of twice, 15 m off or more (town %i)',
	(seed) => {
		const { came, wrong } = hunted(seed, 8);
		expect(wrong).toEqual([]);
		expect(came).toBeGreaterThan(5);
	},
	60_000
);
