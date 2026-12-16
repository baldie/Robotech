import { describe, expect, it } from 'vitest';
import { WHITE_DRAGON } from './layout';
import { cityLayout } from './simCity';

/**
 * Every city has its White Dragon (#1705): one building, on the shipped city
 * settings, whatever depots, prefabs or landmark towers take. Seeds 5, 12, 37,
 * 74, 75 and 87 lost it to a depot, a tower or a prefab before the fix.
 */
const SEEDS = Array.from({ length: 100 }, (_, i) => i);

describe('the White Dragon in every city (#1705)', () => {
	it.each(SEEDS)('city %i has exactly one White Dragon building', (seed) => {
		const layout = cityLayout('', seed);
		const ids = new Set(
			layout.signs.filter((s) => !s.roof && s.label === WHITE_DRAGON).map((s) => s.building)
		);
		expect([...ids], `city ${seed}`).toHaveLength(1);
		const [id] = [...ids];
		expect(id, `city ${seed}`).toBeGreaterThanOrEqual(0);
		const b = layout.buildings[id!]!;
		expect(b.depot ?? b.prefab, `city ${seed}: its building replaced`).toBeUndefined();
	});
});
