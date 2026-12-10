import { describe, expect, it } from 'vitest';
import { SHUTTER_FACE, SHUTTER_TEXELS, shutterTexels } from './shutterTexture';

describe('the shutter’s face (#420)', () => {
	const { width: w, height: h } = SHUTTER_TEXELS;
	const texels = shutterTexels();
	const at = (u: number, v: number) => {
		const i = (Math.floor(v * h) * w + Math.floor(u * w)) * 4;
		return [...texels.slice(i, i + 4)];
	};

	it('is a power-of-two RGBA square', () => {
		expect(Math.log2(w) % 1).toBe(0);
		expect(Math.log2(h) % 1).toBe(0);
		expect(texels.length).toBe(w * h * 4);
	});

	it('is opaque but for the vision slot, which a lobby shows through', () => {
		const { slot, glassAlpha } = SHUTTER_FACE;
		let clear = 0;
		for (let i = 3; i < texels.length; i += 4) if (texels[i]! < 255) clear++;
		const area = (slot.u1 - slot.u0) * (slot.v1 - slot.v0) * w * h;
		expect(clear).toBeGreaterThan(area * 0.7);
		expect(clear).toBeLessThan(area * 1.3);
		expect(at((slot.u0 + slot.u1) / 2, (slot.v0 + slot.v1) / 2)[3]).toBe(
			Math.round(glassAlpha * 255)
		);
	});

	it('has its hazard band at the foot, row 0, and yellow in it', () => {
		const band = [...Array(w).keys()].map((x) => at(x / w, SHUTTER_FACE.hazard / 2));
		expect(band.some(([r, g, b]) => r! > 200 && g! > 150 && b! < 80)).toBe(true);
		const top = [...Array(w).keys()].map((x) => at(x / w, 0.95));
		expect(top.some(([r, g, b]) => r! > 200 && g! > 150 && b! < 80)).toBe(false);
	});
});
