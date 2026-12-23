import { describe, expect, it } from 'vitest';
import { MAX_TOP } from './layout';
import { fromCentre, TOWERS, towerPicks } from './prefabs';
import { cityLayout } from './simCity';

// The landmark towers (#1294) over many cities: the sample in prefabs.test, every seed here (#472).
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('the landmark towers, every seed (#1294)', () => {
	for (const seed of SEEDS)
		it(`seed ${seed}: three or four, one of each kind, downtown, under the girders`, () => {
			const city = cityLayout('?landmarks=off', seed);
			const picks = towerPicks(city);
			expect(picks.length).toBeGreaterThanOrEqual(3);
			expect(new Set(picks.map((p) => p.kind)).size).toBe(picks.length);
			const laid = cityLayout('', seed);
			for (const { id, kind } of picks) {
				const b = laid.buildings[id]!;
				expect(b.prefab?.id).toBe(kind);
				expect(
					fromCentre(city, (b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2)
				).toBeLessThanOrEqual(TOWERS.downtown);
				for (const p of b.parts) expect(p.y1).toBeLessThan(MAX_TOP);
			}
		});
});
