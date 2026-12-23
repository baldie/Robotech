import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { buildCity } from './build';
import { budgetChecks, full } from './build.checks';

// The three heaviest cities of seeds 0-39 (#297): the sweep behind build.test.ts's
// seed 29 (#472). Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's
// `ci` job run it.
describe('buildCity, the heaviest seeds', () => {
	budgetChecks([29, 27, 11]);
});

describe('buildCity', () => {
	// Seed 29, the heaviest on both lines; 27 and 11 too in build.sweep.test.ts,
	// which `npm run ci` and CI run (#472).
	budgetChecks([29]);

	it('winds every triangle of the road paint face up, so none is culled (#512)', () => {
		// Geo.quad's convention: a face looks along cross(c - a, b - a). One wound
		// the other way faces down, and the material culls it: never drawn.
		const paint = [
			full.markings,
			buildCity(macrossCity(5), { lowPower: true }).markings,
			buildCity(macrossCity(29), { lowPower: false }).markings
		];
		for (const g of paint) {
			const p = g.positions;
			let down = 0;
			for (let t = 0; t < g.indices.length; t += 3) {
				const [i, j, k] = [g.indices[t]! * 3, g.indices[t + 1]! * 3, g.indices[t + 2]! * 3];
				const ux = p[k]! - p[i]!,
					uz = p[k + 2]! - p[i + 2]!,
					vx = p[j]! - p[i]!,
					vz = p[j + 2]! - p[i + 2]!;
				// y of cross(c - a, b - a); an arrow head's folded half has none.
				if (uz * vx - ux * vz < -1e-9 || g.normals[i + 1]! < 0.999) down++;
			}
			expect(down).toBe(0);
		}
	});
});
