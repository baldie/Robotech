import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CVR3_SHELL, HELMET_STRIPE, liveryShift, onStripe } from '../../core/livery/livery';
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

const { u0, v0, u1, v1 } = HELMET_STRIPE;
const STRIPE = [u0, v0, u1, v1];
const { u0: u0of, v0: v0of, u1: u1of, v1: v1of } = CVR3_SHELL;

describe('the pilot livery shader (#1578)', () => {
	it('adds nothing for red, so the single-player pilot draws as today', () => {
		expect(pilotLivery('red')).toEqual({ defines: [], uniforms: [], shift: 0, region: STRIPE });
	});

	it('turns the stripe for any other colour, by the core shift as a fraction of a turn', () => {
		const blue = pilotLivery('blue');
		expect(blue.defines).toEqual(['#define LIVERY']);
		expect(blue.uniforms).toEqual(['liveryShift', 'liveryRegion']);
		expect(blue.shift).toBeCloseTo(liveryShift('blue') / 360, 9);
		expect(pilotLivery({ hue: 150 }).shift).toBeCloseTo(liveryShift({ hue: 150 }) / 360, 9);
	});

	it("takes core's helmet region: the stripe, or the CVR-3 shell (#2911)", () => {
		expect(pilotLivery('blue').region).toEqual(STRIPE);
		expect(pilotLivery('blue', CVR3_SHELL).region).toEqual([
			CVR3_SHELL.u0,
			CVR3_SHELL.v0,
			CVR3_SHELL.u1,
			CVR3_SHELL.v1
		]);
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

describe("the CVR-3 pilot's atlas (#2911)", () => {
	it('is red where core names the helmet shell, with none of the maker’s blue left', async () => {
		const { data, info } = await sharp(glbImage('public/assets/pilot-cvr3/slice/pilot.glb'))
			.raw()
			.toBuffer({ resolveWithObject: true });
		const { width, height, channels } = info;
		let shell = 0;
		let dark = 0;
		let blue = 0;
		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				const i = (y * width + x) * channels;
				const rgb = [data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255] as const;
				const [u, v] = [(x + 0.5) / width, (y + 0.5) / height];
				const helmet = u > u0of && u < u1of && v > v0of && v < v1of;
				if (onStripe(u, v, rgb, CVR3_SHELL)) shell++;
				// The visor, painted near-black (#3068): no face behind it.
				if (helmet && Math.max(...rgb) < 0.1) dark++;
				// The bright blue the download's named rider came in, on the helmet and the knees.
				if (rgb[2] > 0.5 && rgb[2] - rgb[0] > 0.25) blue++;
			}
		const region =
			(CVR3_SHELL.u1 - CVR3_SHELL.u0) * (CVR3_SHELL.v1 - CVR3_SHELL.v0) * width * height;
		expect(shell).toBeGreaterThan(region * 0.15);
		expect(shell).toBeLessThan(region * 0.6);
		expect(dark).toBeGreaterThan(region * 0.1);
		expect(blue).toBeLessThan(width * height * 0.001);
	});
});
