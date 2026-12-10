import { expect, it } from 'vitest';
import { groundSlabs, KERB, LAWN, MEDIAN_TOP } from './ground';
import { groundSurface } from './surface';
import { cityLayout } from './city.fixtures';

const layout = cityLayout(5);
const slabs = groundSlabs(layout);

it('raises the paving to the kerb, every park its lawn, the median its planter (#483)', () => {
	const paving = slabs.filter((s) => s.kind === 'paving');
	expect(paving.length).toBeGreaterThan(10);
	for (const s of paving) expect(s.y1 - s.y0).toBeCloseTo(KERB, 6);
	const parks = layout.open.filter((o) => o.kind === 'park');
	expect(slabs.filter((s) => s.kind === 'park')).toHaveLength(parks.length);
	for (const s of slabs.filter((s) => s.kind === 'park')) expect(s.y1 - s.y0).toBeCloseTo(LAWN, 6);
	for (const s of slabs.filter((s) => s.kind === 'median')) expect(s.y1).toBeCloseTo(MEDIAN_TOP, 6);
});

it('is grass on top of every lawn and median, by core/city/surface (#483)', () => {
	for (const s of slabs.filter((s) => s.kind !== 'paving')) {
		const at = { x: (s.x0 + s.x1) / 2, y: s.y1, z: (s.z0 + s.z1) / 2 };
		expect(groundSurface(layout, at)).toBe('grass');
	}
});
