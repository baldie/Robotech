import { describe, expect, it } from 'vitest';
import { createInteriors } from './interior';
import { macrossCity } from './levels';
import { furnishOfficeFloor } from './office';
import { furnishFloor } from './furnish';
import { seeded } from '../breach/random';

const city = macrossCity(5);
const interiors = createInteriors(city, 64);

describe('office interiors timing (#317)', () => {
	it('furnish a floor at the door for a fraction of what the whole building cost before', () => {
		// Relative, so a loaded runner slows both alike: #318's furnishing did every
		// floor at once; offices are furnished a floor at a time (render/city/officeView).
		const inside = interiors.interiorFor(373);
		const time = (f: () => void) => {
			const runs: number[] = [];
			for (let i = 0; i < 3; i++) {
				const t = performance.now();
				f();
				runs.push(performance.now() - t);
			}
			return Math.min(...runs);
		};
		// furnishInterior keeps what it worked out (#675): time the work itself, every floor.
		const before = time(() => {
			const rnd = seeded(inside.seed * 31 + 318);
			for (const floor of inside.floors) furnishFloor(inside, floor, rnd);
		});
		let worst = 0;
		for (let k = 0; k < inside.floors.length; k++)
			worst = Math.max(
				worst,
				time(() => furnishOfficeFloor(inside, k))
			);
		expect(worst).toBeLessThan(before / 4);
	});
});
