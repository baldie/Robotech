import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { HELMET_STRIPE, liveryShift, onStripe } from '../../core/multiplayer/livery';
import { LIVERY_GLSL, pilotLivery } from './pilotLivery';

/** The first image of a GLB, as its bytes. */
function glbImage(path: string): Buffer {
	const glb = readFileSync(path);
	const jsonLength = glb.readUInt32LE(12);
	const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8')) as {
		images: { bufferView: number }[];
		bufferViews: { byteOffset?: number; byteLength: number }[];
	};
	const bin = glb.subarray(20 + jsonLength + 8);
	const view = json.bufferViews[json.images[0]!.bufferView]!;
	return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}

describe('the pilot livery shader (#1578)', () => {
	it('adds nothing for red, so the single-player pilot draws as today', () => {
		expect(pilotLivery('red')).toEqual({ defines: [], uniforms: [], shift: 0 });
	});

	it('turns the stripe for any other colour, by the core shift as a fraction of a turn', () => {
		const blue = pilotLivery('blue');
		expect(blue.defines).toEqual(['#define LIVERY']);
		expect(blue.uniforms).toEqual(['liveryShift']);
		expect(blue.shift).toBeCloseTo(liveryShift('blue') / 360, 9);
		expect(pilotLivery({ hue: 150 }).shift).toBeCloseTo(liveryShift({ hue: 150 }) / 360, 9);
	});

	it("mirrors core's helmet stripe region", () => {
		for (const k of ['u0', 'v0', 'u1', 'v1'] as const)
			expect(LIVERY_GLSL).toContain(HELMET_STRIPE[k].toFixed(4));
		expect(LIVERY_GLSL).toContain('vec3 livery(vec3 c, vec2 uv)');
	});
});

describe("the shipped pilot's atlas (#1578)", () => {
	it('holds the helmet stripe where core names it', async () => {
		const { data, info } = await sharp(glbImage('public/assets/pilot-trellis/slice/pilot.glb'))
			.raw()
			.toBuffer({ resolveWithObject: true });
		const { width, height, channels } = info;
		let stripe = 0;
		let region = 0;
		for (let y = Math.floor(HELMET_STRIPE.v0 * height); y < HELMET_STRIPE.v1 * height; y++)
			for (let x = Math.floor(HELMET_STRIPE.u0 * width); x < HELMET_STRIPE.u1 * width; x++) {
				const i = (y * width + x) * channels;
				region++;
				const rgb = [data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255] as const;
				if (onStripe((x + 0.5) / width, (y + 0.5) / height, rgb)) stripe++;
			}
		// The red chevron and its two side marks: about a third of the region; the rest white and visor.
		expect(stripe).toBeGreaterThan(15_000);
		expect(stripe).toBeLessThan(region * 0.6);
	});
});
