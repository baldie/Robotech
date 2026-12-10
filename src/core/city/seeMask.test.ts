import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { createSeeMask, SEE_CELL, SEE_INWARD } from './seeMask';

const city = macrossCity(1);

/** Points `SEE_INWARD` in from each side of a building's lot: where its facades on that side read the plan. */
function inward(id: number): [number, number][] {
	const l = city.buildings[id]!.lot;
	const mx = (l.x0 + l.x1) / 2,
		mz = (l.z0 + l.z1) / 2;
	const d = SEE_INWARD;
	return [
		[l.x0 + d, mz],
		[l.x1 - d, mz],
		[mx, l.z0 + d],
		[mx, l.z1 - d],
		[l.x0 + d, l.z0 + d],
		[l.x1 - d, l.z1 - d],
		[l.x0 + d, l.z1 - d],
		[l.x1 - d, l.z0 + d]
	];
}

describe('createSeeMask (#629)', () => {
	it('starts clear: every window painted', () => {
		const mask = createSeeMask(city);
		expect(mask.data.every((v) => v === 0)).toBe(true);
	});

	it('reads, in from every facade, its own building and never the one next door', () => {
		const mask = createSeeMask(city);
		// Every other building drawn: each neighbour of a drawn one is not, mostly.
		const drawn = new Set(city.buildings.map((_, id) => id).filter((id) => id % 2 === 0));
		expect(mask.set(drawn)).toBe(true);
		city.buildings.forEach((_, id) => {
			for (const [x, z] of inward(id))
				expect(mask.at(x, z), `building ${id}`).toBe(drawn.has(id) ? 255 : 0);
		});
	});

	it('clears a building let go, and says when nothing changed', () => {
		const mask = createSeeMask(city);
		mask.set(new Set([3, 4]));
		expect(mask.set(new Set([3, 4]))).toBe(false);
		expect(mask.set(new Set([4]))).toBe(true);
		for (const [x, z] of inward(3)) expect(mask.at(x, z)).toBe(0);
		for (const [x, z] of inward(4)) expect(mask.at(x, z)).toBe(255);
		mask.set(new Set());
		expect(mask.data.every((v) => v === 0)).toBe(true);
	});

	it('is small: a byte a cell over the whole city', () => {
		const mask = createSeeMask(city);
		expect(mask.data.length).toBe(mask.width * mask.height);
		expect(mask.data.length).toBeLessThan(1_000_000);
		expect(SEE_INWARD - (SEE_CELL * Math.SQRT2) / 2).toBeGreaterThan(1);
	});
});
