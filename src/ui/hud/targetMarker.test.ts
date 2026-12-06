import { describe, expect, it } from 'vitest';
import { placeMarker } from './targetMarker';

describe('placeMarker', () => {
	it('boxes a target that is on screen, in screen fractions with y down', () => {
		const p = placeMarker({ x: 0.5, y: 0.5, behind: false });
		expect(p.kind).toBe('box');
		expect(p.x).toBeCloseTo(0.75, 6);
		expect(p.y).toBeCloseTo(0.25, 6);
	});

	it('pins an off-screen target to the nearest edge, pointing at it', () => {
		const p = placeMarker({ x: 3, y: 0, behind: false });
		expect(p.kind).toBe('arrow');
		expect(p.x).toBeGreaterThan(0.9);
		expect(p.x).toBeLessThan(1);
		expect(p.y).toBeCloseTo(0.5, 6);
		expect(p.angle).toBeCloseTo(0, 6);
	});

	it('points up for a target above the view', () => {
		const p = placeMarker({ x: 0, y: 4, behind: false });
		expect(p.y).toBeLessThan(0.1);
		expect(p.angle).toBeCloseTo(-90, 6);
	});

	it('mirrors a target behind the camera, so the arrow says which way to turn', () => {
		// A point behind and to the left projects to the right of centre.
		const p = placeMarker({ x: 0.4, y: 0, behind: true });
		expect(p.kind).toBe('arrow');
		expect(p.x).toBeLessThan(0.1);
		expect(Math.abs(p.angle)).toBeCloseTo(180, 6);
	});

	it('still gives a direction for a target dead astern', () => {
		const p = placeMarker({ x: 0, y: 0, behind: true });
		expect(p.kind).toBe('arrow');
		expect(p.y).toBeGreaterThan(0.9);
	});

	it('aims in pixels, not normalised units, on a wide screen', () => {
		// Up and to the right by equal NDC amounts is 29.4 degrees above
		// horizontal on a 16:9 screen, not 45.
		const p = placeMarker({ x: 1.5, y: 1.5, behind: false }, 16 / 9);
		expect(p.kind).toBe('arrow');
		expect(p.angle).toBeCloseTo((Math.atan2(-1, 16 / 9) * 180) / Math.PI, 6);
	});

	it('aims in pixels on a portrait screen', () => {
		const p = placeMarker({ x: 2, y: -1, behind: false }, 9 / 16);
		expect(p.angle).toBeCloseTo((Math.atan2(1, 2 * (9 / 16)) * 180) / Math.PI, 6);
	});
});
