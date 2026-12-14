import { describe, expect, it } from 'vitest';
import { glassEnd, setOpenEnds, windowRects } from './facade';
import { glassCornerChecks } from './glassCorners.checks';
import { macrossCity } from './levels';

describe('glassEnd (#933)', () => {
	const curtain = { period: 2, a: 0, b: 0.2, gap: true } as const;
	const grid = { period: 4.5, a: 1, b: 3 } as const;

	it('stops a face its pattern’s solid lead short of its far end', () => {
		// A curtain wall 27 m long: its last pane ran 26.2 to 27, into the corner.
		expect(glassEnd(curtain, 27)).toBeCloseTo(26.8);
		// A grid wall ending in the middle of a pane: a 1 m pier at each end.
		expect(glassEnd(grid, 11.5)).toBeCloseTo(10.5);
	});

	it('leaves a last pane too thin to read to the solid', () => {
		// 26.25 less the mullion leaves 0.05 m of glass past the last mullion: none.
		expect(glassEnd(curtain, 26.45)).toBeCloseTo(26.2);
	});

	it('has no end on a round wall, nor with ?glassfix=off', () => {
		expect(glassEnd(curtain, null)).toBe(Infinity);
		setOpenEnds(true);
		try {
			expect(glassEnd(curtain, 27)).toBe(Infinity);
			expect(windowRects('curtain', false, 0, 27, 8, 11.7, 40, false, 27).at(-1)!.u1).toBe(27);
		} finally {
			setOpenEnds(false);
		}
		expect(windowRects('curtain', false, 0, 27, 8, 11.7, 40, false, 27).at(-1)!.u1).toBeCloseTo(
			26.8
		);
	});
});

// A seeded sample of the game's own city (#933, #472): every sixth building,
// every tenth built inside. The sweep (glassCorners.sweep.test.ts) runs them all.
const city = macrossCity(1);
describe('glazed corners closed, a sample of the city', () => {
	glassCornerChecks({
		city,
		ids: city.buildings.map((_, id) => id).filter((id) => id % 6 === 0),
		insides: (id) => id % 60 === 0
	});
});
