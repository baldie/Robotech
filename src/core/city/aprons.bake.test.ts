import { describe, expect, it } from 'vitest';
import { carOverlaps, entryAprons, parkedCars } from './dressing';
import { macrossCity } from './levels';

describe('parked cars and the way up, 100 seeds (#322)', () => {
	it('no car stands on any ramp or stair entry', () => {
		let entries = 0;
		for (let seed = 1; seed <= 100; seed++) {
			const city = macrossCity(seed, { levels: true });
			const aprons = entryAprons(city);
			entries += aprons.length;
			for (const c of parkedCars(city))
				for (const a of aprons) expect(carOverlaps(c, a), `seed ${seed}`).toBe(false);
		}
		expect(entries).toBeGreaterThan(1000);
	}, 300_000);
});
