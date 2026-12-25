// The Destroid cutscene's impact shot sees its shells land (#3076): the
// issue's own case, a foe on a roof, and a sample of a city's roofs
// (stand.sweep.test.ts has many cities).
import { describe, expect, it, vi } from 'vitest';
import { checkStands, shotFrom, standCity } from './stand.checks';
import type { RoofPart } from './beacon';
import { clear } from '../world/occlusion';

// The real thing, its lines of sight counted (#3084).
vi.mock(import('../world/occlusion'), async (original) => {
	const real = await original();
	return { ...real, clear: vi.fn(real.clear) };
});

describe('the impact shot is clear of the buildings (#3076)', () => {
	const city = standCity(1);

	it("city 1, building 48's roof, a foe at (-1185, 532): the tower no longer hides the landings", () => {
		const shot = shotFrom(city, 48, { x: -1185, y: 0, z: 532.098 })!;
		expect(shot.rounds).toBe(7);
		expect(shot.seen).toBeGreaterThanOrEqual(5);
		expect(shot.targetSeen).toBe(true);
	});

	it('a foe up on a roof: the landings there are in sight', () => {
		const mid = (r: RoofPart) => ({ x: (r.x0 + r.x1) / 2, y: r.y1, z: (r.z0 + r.z1) / 2 });
		const at = mid(city.roofs.filter((r) => r.building === 48).at(-1)!);
		// Each building's top.
		const roofs = [...new Map(city.roofs.map((r) => [r.building, r])).values()]
			.filter((r) => r.y1 > 15 && r.y1 < 60)
			.map(mid)
			.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) > 60)
			.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))
			.slice(0, 5);
		expect(roofs).toHaveLength(5);
		const lines: number[] = [];
		for (const foe of roofs) {
			vi.mocked(clear).mockClear();
			expect(shotFrom(city, 48, foe)!.seen).toBeGreaterThan(0);
			// Not every stand tried for a target, and landings, inside the building (#3084): 144 of them.
			lines.push(vi.mocked(clear).mock.calls.length);
		}
		expect(Math.max(...lines), `lines of sight: ${lines.join(', ')}`).toBeLessThan(144);
	});

	it('a sample of city 2', () => checkStands(2, 12, 3));
});
