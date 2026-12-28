import { describe, expect, it } from 'vitest';
import { DRAW_CAP_PIXELS, drawScale, pickDrawCap } from './drawSize';

const drawn = (width: number, height: number, scale: number) =>
	Math.floor(width / scale) * Math.floor(height / scale);

describe('the drawing size cap (#3365)', () => {
	it('leaves a page under the cap drawn a pixel for a pixel', () => {
		expect(drawScale(411, 802)).toBe(1);
		expect(drawScale(822, 1602 - 30)).toBe(1);
	});

	it('draws the captured 1464x2722 page within the cap, and close to it', () => {
		const pixels = drawn(1464, 2722, drawScale(1464, 2722));
		expect(pixels).toBeLessThanOrEqual(DRAW_CAP_PIXELS);
		expect(pixels).toBeGreaterThan(DRAW_CAP_PIXELS * 0.99);
	});

	it('is the same turned on its side', () => {
		expect(drawScale(2722, 1464)).toBe(drawScale(1464, 2722));
	});

	it('draws a page with no size yet as it is', () => {
		expect(drawScale(0, 0)).toBe(1);
	});

	it('caps a large phone or tablet page by default', () => {
		expect(pickDrawCap('', true)).toBe(true);
		expect(drawScale(1464, 2722)).toBeGreaterThan(1);
	});

	it('never caps a desktop computer, whatever the link says', () => {
		expect(pickDrawCap('', false)).toBe(false);
		expect(pickDrawCap('?drawcap=on', false)).toBe(false);
	});

	it('turns off with ?drawcap=off, and an old ?drawcap=on still works', () => {
		expect(pickDrawCap('?drawcap=off', true)).toBe(false);
		expect(pickDrawCap('?drawcap=OFF', true)).toBe(false);
		expect(pickDrawCap('?drawcap=on', true)).toBe(true);
	});
});
