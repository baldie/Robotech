import { expect, it } from 'vitest';
import { groundSlabs, KERB, LAWN, MEDIAN_TOP } from './ground';
import { cityLayout } from './layout';
import { groundSurface } from './surface';

const layout = cityLayout(5);
const slabs = groundSlabs(layout);

it('raises the paving to the kerb, every park its lawn, the median its planter (#483)', () => {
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
	for (const s of slabs.filter((s) => s.kind === 'median')) expect(s.y1).toBeCloseTo(MEDIAN_TOP, 6);
});

it('is grass on top of every lawn and median, by core/city/surface (#483)', () => {
	for (const s of slabs.filter((s) => s.kind !== 'paving')) {
		const at = { x: (s.x0 + s.x1) / 2, y: s.y1, z: (s.z0 + s.z1) / 2 };
		expect(groundSurface(layout, at)).toBe('grass');
	}
});
