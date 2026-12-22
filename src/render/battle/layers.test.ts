import { describe, expect, it } from 'vitest';
import { STAR_RADIUS } from '../sky';
import { FIRE_RADIUS, shipRadius, TONE_LIFT, wrapTime } from './index';

describe('ship layering (#68 review)', () => {
	it('puts each farther ship on its own deeper shell, so depth agrees with draw order', () => {
		for (const count of [3, 6, 9, 11, 20]) {
			for (let rank = 1; rank < count; rank++) {
				// Ships are sorted farthest first: rank 0 is the most hazed.
				expect(shipRadius(rank - 1, count)).toBeGreaterThan(shipRadius(rank, count));
				// Room for the lit band's lift, up to a look as crowded as B.
				if (count <= 6) {
					expect(shipRadius(rank - 1, count) - shipRadius(rank, count)).toBeGreaterThan(
						TONE_LIFT + 15
					);
				}
			}
			expect(shipRadius(count - 1, count) - TONE_LIFT).toBeGreaterThan(FIRE_RADIUS);
			expect(shipRadius(0, count)).toBeLessThan(STAR_RADIUS);
		}
	});
});

describe('wrapTime', () => {
	it('keeps the shader clock small so mediump GPUs do not stutter after minutes', () => {
		expect(wrapTime(5)).toBe(5);
		expect(wrapTime(3605)).toBeCloseTo(5);
		expect(wrapTime(86_400 + 1.5)).toBeCloseTo(1.5);
	});
});
