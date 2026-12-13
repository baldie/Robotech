import { describe, expect, it } from 'vitest';
import { AC_HITS, AcUnitHits } from './acUnitHits';
import { expectTakesFire, oneOfEachKind } from './acUnitHits.checks';
import { AcUnits } from './acUnits';
import { acCity, kindOf, kindsThatHold } from './acUnits.checks';

// Air conditioners taking fire (#1124), on a seeded sample: one unit of every
// kind of building that holds them, in one city. acUnitHits.sweep.test.ts runs
// every seed of the sweep.

const city = acCity(3);

describe('the air conditioners take fire (#1124)', () => {
	it('on every kind of building that holds them: a round stops on the unit, a few or a missile shake it loose', () => {
		const sample = oneOfEachKind(city);
		const kinds = new Set(sample.map((u) => kindOf(city.layout, u)));
		for (const kind of kindsThatHold(city.layout)) expect(kinds.has(kind), kind).toBe(true);
		expectTakesFire(city, sample);
	});

	it('a heavy foot shakes loose only what hangs over it', () => {
		const ac = new AcUnits(city.layout, city.desktop);
		const hits = new AcUnitHits(ac);
		const u = city.desktop[0]!;
		const street = { x: u.rest.x, y: u.rest.y, z: u.rest.z };
		expect(hits.blast('stomp', { ...street, x: street.x + 40 }, 1, 0)).toBe(0);
		expect(hits.blast('landing', street, 1, 0)).toBeGreaterThanOrEqual(1);
		expect(ac.stateOf(u)).toBeDefined();
	});

	it('takes a few rounds, guessed', () => {
		expect(AC_HITS.rounds).toBeGreaterThanOrEqual(2);
		expect(AC_HITS.rounds).toBeLessThanOrEqual(5);
	});

	it('costs next to nothing a round, against every unit in the city', () => {
		const hits = new AcUnitHits(new AcUnits(city.layout, city.desktop));
		// Rounds across the whole city at the units' heights, the worst case for the buckets.
		const t0 = performance.now();
		const N = 2000;
		for (let i = 0; i < N; i++) {
			const a = (i / N) * Math.PI * 2;
			hits.strike(
				{ x: Math.cos(a) * 300, y: 15, z: Math.sin(a) * 300 },
				{ x: -Math.cos(a) * 300, y: 12, z: -Math.sin(a) * 300 }
			);
		}
		const per = (performance.now() - t0) / N;
		// A generous line for a slow runner: a frame's dozen rounds stay far under a millisecond.
		expect(per).toBeLessThan(0.25);
	});
});
