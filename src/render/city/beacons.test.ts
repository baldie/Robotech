import { describe, expect, it } from 'vitest';
import { BEACON_MIN_PIXELS, BEACON_RADIUS, beaconRadius, BEACON_VERTEX } from './beacons';

// A 1080-pixel-high view at the city camera's ~0.8 rad vertical field.
const HEIGHT = 1080;
const P11 = 1 / Math.tan(0.4);
const pixels = (radius: number, depth: number) => (radius * HEIGHT * P11) / (2 * depth);
/** A window pane is about 1.6 m wide. */
const WINDOW = 1.6;

describe('roof warning light size', () => {
	it('is a lamp up close, well under a window', () => {
		expect(beaconRadius(80, HEIGHT, P11)).toBe(BEACON_RADIUS);
		expect(2 * BEACON_RADIUS).toBeLessThan(WINDOW);
	});

	it('shrinks on screen with range, down to a pixel floor', () => {
		expect(pixels(beaconRadius(100, HEIGHT, P11), 100)).toBeGreaterThan(
			pixels(beaconRadius(400, HEIGHT, P11), 400)
		);
		const far = pixels(beaconRadius(3000, HEIGHT, P11), 3000);
		expect(far).toBeCloseTo(BEACON_MIN_PIXELS, 5);
	});

	it('is never wider than a window until a window is under two pixels', () => {
		for (const depth of [50, 200, 600, 1200]) {
			if (pixels(WINDOW, depth) < 2) continue;
			expect(2 * beaconRadius(depth, HEIGHT, P11)).toBeLessThan(WINDOW);
		}
	});

	it('draws the same rule in the shader', () => {
		expect(BEACON_VERTEX).toContain('projection[1][1]');
		expect(BEACON_VERTEX).toContain('viewHeight');
	});
});
