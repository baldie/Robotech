import { describe, expect, it } from 'vitest';
import { DOOR_LIGHT, SHUTTER_FACE, SHUTTER_TEXELS, shutterTexels } from './shutterTexture';

describe('a door leaf’s face (#529)', () => {
	const { width: w, height: h } = SHUTTER_TEXELS;
	const texels = shutterTexels();
	const at = (u: number, v: number) => {
		const i = (Math.floor(v * h) * w + Math.floor(u * w)) * 4;
		return [...texels.slice(i, i + 4)];
	};
	/** Cyan-white, as only a light strip is: green and blue well over red. */
	const lit = ([r, g, b]: number[]) =>
		g! - r! > (DOOR_LIGHT[1] - DOOR_LIGHT[0]) * 255 * 0.6 && b! > 230;

	it('is a power-of-two RGBA rectangle, made once and shared', () => {
		expect(Math.log2(w) % 1).toBe(0);
		expect(Math.log2(h) % 1).toBe(0);
		expect(texels.length).toBe(w * h * 4);
		expect(shutterTexels()).toBe(texels);
	});

	it('is opaque but for the frosted glass in the tall panel, which a lobby shows through', () => {
		const { glass, tall, glassAlpha } = SHUTTER_FACE;
		let clear = 0;
		for (let i = 3; i < texels.length; i += 4) if (texels[i]! < 255) clear++;
		// A window of about a fifth of the leaf's height, across the panel's width.
		expect(clear).toBeGreaterThan(w * h * 0.03);
		expect(clear).toBeLessThan(w * h * 0.12);
		const mid = at((tall.uHead + tall.u1) / 2 + 0.05, (glass.v0 + glass.v1) / 2);
		expect(mid[3]).toBe(Math.round(glassAlpha * 255));
	});

	it('is white, with light strips up the outer edge and round its panels', () => {
		const [r, g, b] = at(0.3, 0.6);
		expect(Math.min(r!, g!, b!)).toBeGreaterThan(200);
		const { edge } = SHUTTER_FACE;
		expect(lit(at((edge.u0 + edge.u1) / 2, 0.5))).toBe(true);
		// Crossing the tall panel's seam edge at mid-height meets a strip.
		const row = [...Array(w).keys()].map((x) => at(x / w, 0.4));
		expect(row.slice(Math.floor(0.85 * w)).some(lit)).toBe(true);
		// And no strip in the plain shell between the low panels and the tall one, high up.
		expect(lit(at(0.25, 0.7))).toBe(false);
	});

	it('has a slatted light vent at the top, and the seam line dark', () => {
		const { vent } = SHUTTER_FACE;
		const col = [...Array(h).keys()]
			.map((y) => at(0.5, y / h))
			.slice(Math.floor(vent.v0 * h), Math.ceil(vent.v1 * h));
		expect(col.some(lit)).toBe(true);
		expect(col.some((c) => !lit(c))).toBe(true);
		expect(Math.max(...at(0.995, 0.5).slice(0, 3))).toBeLessThan(120);
	});
});
