import { describe, expect, it } from 'vitest';
import { doorPlate, doorShift, DOOR_DEPTH } from './doors';
import { tornOutline } from './tear';

const outline = tornOutline();
const reach = Math.max(...outline.map((p) => Math.abs(p.u)));
const tall = Math.max(...outline.map((p) => Math.abs(p.v)));

function bounds(positions: number[], axis: 0 | 1 | 2) {
	const values = positions.filter((_, i) => i % 3 === axis);
	return { min: Math.min(...values), max: Math.max(...values) };
}

describe('the door plates (#200)', () => {
	for (const side of [-1, 1] as const) {
		const plate = doorPlate(outline, side);

		it(`(${side < 0 ? 'left' : 'right'}) closed, covers its half of the hole and meets the other at the centre`, () => {
			const u = bounds(plate.positions, 0);
			const v = bounds(plate.positions, 1);
			if (side < 0) {
				expect(u.min).toBeLessThanOrEqual(-reach);
				expect(u.max).toBeGreaterThanOrEqual(0);
			} else {
				expect(u.max).toBeGreaterThanOrEqual(reach);
				expect(u.min).toBeLessThanOrEqual(0);
			}
			expect(v.min).toBeLessThanOrEqual(-tall);
			expect(v.max).toBeGreaterThanOrEqual(tall);
		});

		it(`(${side < 0 ? 'left' : 'right'}) open, sits wholly outside the hole, behind the plane`, () => {
			const u = bounds(plate.positions, 0);
			const shift = doorShift(0, side, outline);
			if (side < 0) expect(u.max + shift).toBeLessThanOrEqual(-reach);
			else expect(u.min + shift).toBeGreaterThanOrEqual(reach);
			expect(Math.abs(doorShift(1, side, outline))).toBe(0);
			const d = bounds(plate.positions, 2);
			expect(d.min).toBeGreaterThan(0);
			expect(d.min).toBeGreaterThanOrEqual(DOOR_DEPTH - 5);
		});

		it(`(${side < 0 ? 'left' : 'right'}) is a closed triangle list with a shade per vertex`, () => {
			expect(plate.positions.length % 3).toBe(0);
			expect(plate.shade).toHaveLength(plate.positions.length / 3);
			expect(plate.indices.length % 3).toBe(0);
			expect(Math.max(...plate.indices)).toBeLessThan(plate.positions.length / 3);
		});
	}
});
