import { describe, expect, it } from 'vitest';
import { cityLayout, HOLD } from './city';

const city = cityLayout();

describe('HOLD', () => {
	it('is a room behind the hole, much bigger than it', () => {
		expect(HOLD.floor).toBeLessThan(-100);
		expect(HOLD.ceiling).toBeGreaterThan(200);
		expect(HOLD.halfWidth).toBeGreaterThan(1000);
		expect(HOLD.back).toBeGreaterThan(1500);
	});
});

describe('cityLayout', () => {
	it('is the same city every run', () => {
		expect(cityLayout()).toEqual(city);
	});

	it('stands a couple of dozen low-poly towers on the floor of the hold', () => {
		expect(city.length).toBeGreaterThanOrEqual(18);
		expect(city.length).toBeLessThanOrEqual(32);
		for (const b of city) {
			expect(b.base).toBe(HOLD.floor);
			expect(b.height).toBeGreaterThan(0);
			expect(HOLD.floor + b.height).toBeLessThan(HOLD.ceiling - 40);
			expect(Math.abs(b.u) + b.width / 2).toBeLessThan(HOLD.halfWidth);
			expect(b.d - b.depth / 2).toBeGreaterThan(60);
			expect(b.d + b.depth / 2).toBeLessThan(HOLD.back - 200);
		}
	});

	it('spreads them in depth, so they move against each other as the player flies in', () => {
		const ds = city.map((b) => b.d);
		expect(Math.min(...ds)).toBeLessThan(400);
		expect(Math.max(...ds)).toBeGreaterThan(1200);
	});

	it('never overlaps two towers', () => {
		for (let i = 0; i < city.length; i++) {
			for (let j = i + 1; j < city.length; j++) {
				const a = city[i]!,
					b = city[j]!;
				const apart =
					Math.abs(a.u - b.u) >= (a.width + b.width) / 2 ||
					Math.abs(a.d - b.d) >= (a.depth + b.depth) / 2;
				expect(apart).toBe(true);
			}
		}
	});

	it('keeps the towers right behind the hole low, so the view opens onto the city', () => {
		for (const b of city) {
			if (Math.abs(b.u) < 250 && b.d < 600) expect(HOLD.floor + b.height).toBeLessThan(-40);
		}
	});
});
