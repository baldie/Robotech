import { expect, it } from 'vitest';
import {
	AVENUE_MEDIAN_TOP,
	drawnStreetPlate,
	groundSlabs,
	KERB,
	LAWN,
	MEDIAN_TOP,
	slabBoxes
} from './ground';
import { cityLayout } from './layout';
import { groundSurface } from './surface';

const layout = cityLayout(5);
const slabs = groundSlabs(layout);

it("raises the paving to the kerb, every park its lawn, the avenue's median its planter (#483)", () => {
	const paving = slabs.filter((s) => s.kind === 'paving');
	expect(paving.length).toBeGreaterThan(10);
	for (const s of paving) expect(s.y1 - s.y0).toBeCloseTo(KERB, 6);
	// Every park its lawn, in pieces between its paths when it is laid out (#2274, core/city/parkPlan).
	const lawns = slabs.filter((s) => s.kind === 'park');
	for (const o of layout.open.filter((o) => o.kind === 'park'))
		expect(
			lawns.some(
				(s) =>
					s.x0 >= o.x0 - 1e-6 && s.x1 <= o.x1 + 1e-6 && s.z0 >= o.z0 - 1e-6 && s.z1 <= o.z1 + 1e-6
			)
		).toBe(true);
	for (const s of lawns)
		expect(
			layout.open.some(
				(o) =>
					s.x0 >= o.x0 - 1e-6 && s.x1 <= o.x1 + 1e-6 && s.z0 >= o.z0 - 1e-6 && s.z1 <= o.z1 + 1e-6
			)
		).toBe(true);
	for (const s of slabs.filter((s) => s.kind === 'park')) expect(s.y1 - s.y0).toBeCloseTo(LAWN, 6);
	for (const s of slabs.filter((s) => s.kind === 'median'))
		expect(s.y1).toBeCloseTo(s.turned ? AVENUE_MEDIAN_TOP : MEDIAN_TOP, 6);
});

it("lays the boulevard's median level with the road, in the road's place (#2840)", () => {
	const flat = slabs.filter((s) => s.kind === 'median' && !s.turned);
	expect(flat.length).toBeGreaterThan(3);
	const plate = drawnStreetPlate(layout);
	for (const g of flat) {
		expect(g.y1).toBe(0);
		// Nothing to stand on over the road, and no road drawn in its plane.
		expect(slabBoxes(g)).toEqual([]);
		expect(plate.filter((r) => r.x0 < g.x1 && r.x1 > g.x0 && r.z0 < g.z1 && r.z1 > g.z0)).toEqual(
			[]
		);
		// The road goes right up to each long edge, so no gap shows beside the grass.
		for (const x of [g.x0 + 0.1, (g.x0 + g.x1) / 2, g.x1 - 0.1])
			for (const z of [g.z0 - 0.01, g.z1 + 0.01])
				expect(plate.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)).toBe(true);
	}
});

it('is grass on top of every lawn and median, by core/city/surface (#483)', () => {
	for (const s of slabs.filter((s) => s.kind !== 'paving')) {
		const at = { x: (s.x0 + s.x1) / 2, y: s.y1, z: (s.z0 + s.z1) / 2 };
		expect(groundSurface(layout, at)).toBe('grass');
	}
});
