// The Shock Trooper in a run of towns (#3425, #3732): soft ground surfacings, mostly above ground walking, flies long gaps.
import { expect, it } from 'vitest';
import { hunted } from './trooperTowns.checks';

it.each([1, 2, 3, 7, 9, 12, 13, 21, 29, 42, 77])(
	'comes up through soft ground alone, warned of twice, spends most of its time walking, and flies long gaps (town %i)',
	(seed) => {
		const { came, wrong, upShare, walkShare, flew, under } = hunted(seed, 8);
		expect(wrong).toEqual([]);
		expect(came).toBeGreaterThanOrEqual(2);
		expect(upShare).toBeGreaterThan(0.65);
		expect(walkShare).toBeGreaterThan(0.5);
		expect(flew).toBeGreaterThanOrEqual(1);
		// Never pacing about down there for want of a way up: town 2 had it four minutes, 13 most of one.
		expect(under).toBeLessThan(20);
	},
	60_000
);
