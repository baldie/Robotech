import { describe, expect, it } from 'vitest';
import { CASSETTE_TRIANGLES, stereoGeometry, tapeGeometry } from './cassetteView';

describe("Minmei's cassette on screen (#450)", () => {
	it('keeps the tape, the stereo and the signs inside the triangles it holds back from the lobbies', () => {
		const tris = (g: { positions: number[] }) => g.positions.length / 9;
		const signs = 4;
		expect(tris(tapeGeometry()) + tris(stereoGeometry()) + signs).toBeLessThanOrEqual(
			CASSETTE_TRIANGLES
		);
	});

	it('stands the tape and the stereo on the floor, at hand height', () => {
		const top = (g: { positions: number[] }) =>
			Math.max(...g.positions.filter((_, i) => i % 3 === 1));
		const bottom = (g: { positions: number[] }) =>
			Math.min(...g.positions.filter((_, i) => i % 3 === 1));
		for (const g of [tapeGeometry(), stereoGeometry()]) {
			expect(bottom(g)).toBeCloseTo(0, 5);
			expect(top(g)).toBeGreaterThan(0.8);
			expect(top(g)).toBeLessThan(1.7);
		}
	});
});
