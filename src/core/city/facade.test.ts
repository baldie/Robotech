import { describe, expect, it } from 'vitest';
import { facadeGlass, windowRects } from './facade';

describe('facadeGlass', () => {
	it('mirrors the shader: no glass on the street storey, none in the last half storey', () => {
		expect(facadeGlass('ribbon', false, 3, 2, 40)).toBe(false);
		expect(facadeGlass('ribbon', false, 3, 6, 40)).toBe(true);
		expect(facadeGlass('ribbon', false, 3, 39.5, 40)).toBe(false);
		expect(facadeGlass('plain', false, 3, 6, 40)).toBe(false);
	});

	it('leaves the ribbon mullions solid, every 6 m', () => {
		expect(facadeGlass('ribbon', false, 6.1, 6, 40)).toBe(false);
		expect(facadeGlass('ribbon', false, 6.4, 6, 40)).toBe(true);
	});

	it('glazes the street storey of a shop part', () => {
		expect(facadeGlass('plain', true, 3, 2, 40)).toBe(true);
		expect(facadeGlass('plain', true, 0.2, 2, 40)).toBe(false);
	});

	it('puts panel windows on every other storey only', () => {
		expect(facadeGlass('panel', false, 4, 6, 60)).toBe(true);
		expect(facadeGlass('panel', false, 4, 10, 60)).toBe(false);
		expect(facadeGlass('panel', false, 4, 14, 60)).toBe(true);
	});
});

describe('windowRects', () => {
	const kinds = ['ribbon', 'grid', 'fins', 'curtain', 'panel', 'banded'] as const;
	it('only cuts where the facade is glass, and finds glass where there is some', () => {
		for (const facade of kinds) {
			for (let storey = 1; storey < 6; storey++) {
				const y0 = storey * 4;
				const rects = windowRects(facade, false, 0, 23, y0, y0 + 3.7, 60);
				for (const r of rects) {
					expect(r.u1).toBeGreaterThan(r.u0);
					expect(r.y1).toBeGreaterThan(r.y0);
					// Every corner (pulled in a hair) is glass.
					for (const u of [r.u0 + 0.01, r.u1 - 0.01, (r.u0 + r.u1) / 2])
						for (const y of [r.y0 + 0.01, r.y1 - 0.01])
							expect(facadeGlass(facade, false, u, y, 60), `${facade} ${u} ${y}`).toBe(true);
				}
				// And no glass is missed: sample the wall.
				for (let u = 0.05; u < 23; u += 0.37)
					for (let y = y0 + 0.05; y < y0 + 3.7; y += 0.29) {
						const inside = rects.some((r) => u >= r.u0 && u <= r.u1 && y >= r.y0 && y <= r.y1);
						expect(inside, `${facade} ${u} ${y}`).toBe(facadeGlass(facade, false, u, y, 60));
					}
			}
		}
	});

	it('cuts the shopfronts on the street storey', () => {
		const rects = windowRects('plain', true, 0, 18, 0.3, 3.7, 40);
		expect(rects).toHaveLength(3);
		expect(rects[0]).toMatchObject({ u0: 0.4, u1: 5.6, y0: 0.3, y1: 3.3 });
	});

	it('clips to the span asked for', () => {
		const rects = windowRects('grid', false, 2, 7, 4, 7.7, 40);
		for (const r of rects) {
			expect(r.u0).toBeGreaterThanOrEqual(2);
			expect(r.u1).toBeLessThanOrEqual(7);
		}
		expect(rects.length).toBe(2);
	});
});
