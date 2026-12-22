import { describe, expect, it } from 'vitest';
import { DECK_LOOK, deckTexels, deckTone } from './deckTexture';

describe("the hangar lift deck's tread plate (#2419)", () => {
	const half = 6.6;

	it('leaves the yellow rim stripes and the margin outside them exactly as drawn', () => {
		// deckModel's stripes: 0.15 to 0.65 m in from the edge, both ways.
		for (let k = 0; k <= 40; k++) {
			const along = -half + (2 * half * k) / 40;
			for (const inset of [0.02, 0.15, 0.4, 0.65, DECK_LOOK.rim - 0.01]) {
				expect(deckTone(half - inset, along, half)).toBe(1);
				expect(deckTone(along, -half + inset, half)).toBe(1);
			}
		}
	});

	it('gives the floor inside them visible texture: plate, raised lozenges and dark seams', () => {
		const tones = new Set<number>();
		let seams = 0,
			lozenges = 0;
		for (let i = 0; i < 200; i++)
			for (let j = 0; j < 200; j++) {
				const t = deckTone(-4 + (8 * i) / 200, -4 + (8 * j) / 200, half);
				tones.add(Math.round(t * 50));
				if (t < 0.5) seams++;
				if (t > 0.9) lozenges++;
			}
		expect(tones.size).toBeGreaterThan(10);
		expect(seams).toBeGreaterThan(0);
		expect(lozenges).toBeGreaterThan(200);
	});

	it('bakes one grey texture a size, mipmappable, and reuses it', () => {
		const t = deckTexels(half, true);
		expect(t.size & (t.size - 1)).toBe(0);
		expect(t.data.length).toBe(t.size * t.size * 4);
		expect(t.side).toBeCloseTo(2 * half);
		expect(deckTexels(half, true)).toBe(t);
		// The corner texel is the rim: white.
		expect([t.data[0], t.data[1], t.data[2], t.data[3]]).toEqual([255, 255, 255, 255]);
	});
});
