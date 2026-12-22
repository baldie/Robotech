import { describe, expect, it } from 'vitest';
import { CITY_LOOK } from '../city/looks';
import {
	breachColours,
	paintBackdrop,
	paintCeiling,
	paintStreets,
	paintWindows,
	type Painter
} from './paint';

/** Every colour a painter lays down, as 0-1 rgb, whatever the call (fill, stroke, gradient stop). */
function colours(paint: Painter): number[][] {
	const seen: number[][] = [];
	const note = (value: unknown) => {
		if (typeof value !== 'string' || !value.startsWith('#')) return;
		const n = parseInt(value.slice(1), 16);
		seen.push([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
	};
	const ctx = new Proxy(
		{},
		{
			set: (_t, key, value) => {
				if (key === 'fillStyle' || key === 'strokeStyle') note(value);
				return true;
			},
			get: (_t, key) =>
				key === 'createLinearGradient'
					? () => ({ addColorStop: (_o: number, c: string) => note(c) })
					: () => {}
		}
	) as unknown as CanvasRenderingContext2D;
	paint(ctx, 512, 128);
	return seen;
}

const luma = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('the city through the breach is the daylit city (#301)', () => {
	it('takes its colours from the city look, not a copy', () => {
		const c = breachColours();
		expect(c.haze).toBe(CITY_LOOK.haze);
		expect(c.glass).toBe(CITY_LOOK.glass);
		expect(c.facades).toHaveLength(CITY_LOOK.palette.length);
		const dim = { ...CITY_LOOK, haze: [0, 0, 0] as const };
		expect(breachColours(dim).haze).toEqual([0, 0, 0]);
	});

	for (const [name, paint] of [
		['backdrop', paintBackdrop],
		['windows', paintWindows],
		['streets', paintStreets],
		['ceiling', paintCeiling]
	] as const) {
		it(`paints no night in the ${name}`, () => {
			const all = colours(paint);
			expect(all.length).toBeGreaterThan(0);
			// The city's own glass is the darkest thing in it (0.4 or so); nothing near black.
			const darkest = Math.min(...all.map(luma));
			expect(darkest).toBeGreaterThan(0.2);
			const mean = all.reduce((a, c) => a + luma(c), 0) / all.length;
			expect(mean).toBeGreaterThan(0.5);
		});
	}
});
