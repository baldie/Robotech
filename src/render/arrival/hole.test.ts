import { describe, expect, it } from 'vitest';
import { holeGeometry, rimOutline } from './hole';

const breach = {
	hole: { x: -1040, y: 440, z: 0 },
	half: { x: 55, z: 75 },
	heading: { x: 1, y: 0, z: 0 }
};

describe('the hole in the ceiling', () => {
	it('stays inside the bay it was given', () => {
		for (const p of rimOutline(breach)) {
			expect(Math.abs(p.x - breach.hole.x)).toBeLessThanOrEqual(breach.half.x + 1e-9);
			expect(Math.abs(p.z - breach.hole.z)).toBeLessThanOrEqual(breach.half.z + 1e-9);
		}
	});

	it('lies under the ceiling plate and hangs down from it, never above', () => {
		const { positions, indices, colors } = holeGeometry(breach);
		for (let i = 1; i < positions.length; i += 3) {
			expect(positions[i]!).toBeLessThan(breach.hole.y);
			expect(positions[i]!).toBeGreaterThan(breach.hole.y - 30);
		}
		expect(indices.length % 3).toBe(0);
		expect(Math.max(...indices)).toBe(positions.length / 3 - 1);
		expect(colors.length).toBe((positions.length / 3) * 4);
	});

	it('is the same hole every run', () => {
		expect(holeGeometry(breach)).toEqual(holeGeometry(breach));
	});
});
