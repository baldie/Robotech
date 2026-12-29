import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { EARTH_HELMET, earthHelmetParts, headJointParts, recolorEarthHelmet } from './earthHelmet';

describe('Earth rider helmet recolour (#3685)', () => {
	it('leaves non-helmet vertices untouched, including the dark-red undersuit', () => {
		const undersuit = [0.569, 0.239, 0.196] as const;
		expect(recolorEarthHelmet(undersuit, 0)).toEqual(undersuit);
		const green = [0.71, 0.804, 0.659] as const;
		expect(recolorEarthHelmet(green, 0)).toEqual(green);
	});

	it('turns dome vertices to dark blue', () => {
		expect(recolorEarthHelmet([0.118, 0.125, 0.149], 1)).toEqual([...EARTH_HELMET.dome]);
		// Even with slight WebP bleed at a dome border, dome islands stay pure dark blue.
		expect(recolorEarthHelmet([0.165, 0.125, 0.149], 1)).toEqual([...EARTH_HELMET.dome]);
	});

	it('turns red helmet panels white while preserving AO shading, black ink outlines, and cool visor pixels', () => {
		// Pure red shell -> crisp white
		const [wr, wg, wb] = recolorEarthHelmet([0.784, 0.196, 0.169], 2);
		expect(wr).toBeCloseTo(EARTH_HELMET.shell[0], 2);
		expect(wg).toBeCloseTo(EARTH_HELMET.shell[1], 2);
		expect(wb).toBeCloseTo(EARTH_HELMET.shell[2], 2);

		// AO-shaded red (65%) -> AO-shaded white (65%), neutral not pink
		const [ar, ag, ab] = recolorEarthHelmet([0.784 * 0.65, 0.196 * 0.65, 0.169 * 0.65], 2);
		expect(ar).toBeCloseTo(EARTH_HELMET.shell[0] * 0.65, 2);
		expect(ag).toBeCloseTo(EARTH_HELMET.shell[1] * 0.65, 2);
		expect(ab).toBeCloseTo(EARTH_HELMET.shell[2] * 0.65, 2);

		// Ink outline on red panel -> stays dark near-neutral ink (no red halo, no blue shift)
		const [ir, ig, ib] = recolorEarthHelmet([0.191, 0.109, 0.119], 2);
		expect(Math.max(ir, ig, ib)).toBeLessThan(0.25);
		expect(Math.abs(ir - ib)).toBeLessThan(0.05);

		// Cool flat visor pixel (#1e2026) on the back-of-dome wedge -> dark blue
		const [vr, vg, vb] = recolorEarthHelmet([31 / 255, 32 / 255, 39 / 255], 2);
		expect(vr).toBeCloseTo(EARTH_HELMET.dome[0], 2);
		expect(vg).toBeCloseTo(EARTH_HELMET.dome[1], 2);
		expect(vb).toBeCloseTo(EARTH_HELMET.dome[2], 2);
	});

	it('tags only head-joint vertices in headJointParts and turns rand-cyclone visor dark blue', () => {
		const joints = [0, 1, 2, 3, 4, 1, 0, 0, 2, 4, 0, 0];
		const weights = [1, 0, 0, 0, 0.8, 0.2, 0, 0, 0.3, 0.7, 0, 0];
		expect(Array.from(headJointParts(joints, weights, 4))).toEqual([0, 3, 3]);
		// Rand's repainted visor (30, 30, 34) -> dark blue
		const [vr, vg, vb] = recolorEarthHelmet([30 / 255, 30 / 255, 34 / 255], 3);
		expect(vr).toBeCloseTo(EARTH_HELMET.dome[0], 2);
		expect(vg).toBeCloseTo(EARTH_HELMET.dome[1], 2);
		expect(vb).toBeCloseTo(EARTH_HELMET.dome[2], 2);
		// Deepest outline ink (20, 20, 22) stays dark
		const [ir, ig, ib] = recolorEarthHelmet([20 / 255, 20 / 255, 22 / 255], 3);
		expect(Math.max(ir, ig, ib)).toBeLessThan(0.15);
	});

	it('separates every dome and shell triangle cleanly on the shipped earth-pilot and earth-rider GLBs', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		for (const path of [
			'public/assets/earth-pilot/slice/pilot.glb',
			'public/assets/earth-rider/slice/rider.glb'
		]) {
			const doc = await io.read(path);
			const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
			const uvs = prim.getAttribute('TEXCOORD_0')!.getArray()!;
			const indices = prim.getIndices()!.getArray()!;
			const tags = earthHelmetParts(uvs, indices);
			const tex = prim.getMaterial()!.getBaseColorTexture()!.getImage()!;
			const { data, info } = await sharp(Buffer.from(tex))
				.raw()
				.toBuffer({ resolveWithObject: true });

			let mixed = 0;
			let domeBlue = 0;
			let shellWhite = 0;
			let shellInk = 0;
			let bodyUntouched = 0;

			for (let t = 0; t < indices.length; t += 3) {
				const a = indices[t]!;
				const b = indices[t + 1]!;
				const c = indices[t + 2]!;
				if (tags[a] !== tags[b] || tags[b] !== tags[c]) {
					mixed++;
					continue;
				}
				const part = tags[a]!;
				if (part === 0) {
					bodyUntouched++;
					continue;
				}
				const cu = (uvs[a * 2]! + uvs[b * 2]! + uvs[c * 2]!) / 3;
				const cv = (uvs[a * 2 + 1]! + uvs[b * 2 + 1]! + uvs[c * 2 + 1]!) / 3;
				const px = Math.min(info.width - 1, Math.max(0, Math.floor(cu * info.width)));
				const py = Math.min(info.height - 1, Math.max(0, Math.floor(cv * info.height)));
				const o = (py * info.width + px) * info.channels;
				const [nr, ng, nb] = recolorEarthHelmet(
					[data[o]! / 255, data[o + 1]! / 255, data[o + 2]! / 255],
					part
				);
				if (nb > nr + 0.15) domeBlue++;
				else if (nr > 0.5 && Math.abs(nr - ng) < 0.1 && Math.abs(nr - nb) < 0.1) shellWhite++;
				else shellInk++;
			}

			expect(mixed, path).toBe(0);
			expect(bodyUntouched, path).toBeGreaterThan(20_000);
			// Front, top, sides, and back wedge of the upper dome all become dark blue.
			expect(domeBlue, path).toBeGreaterThan(640);
			// Side, chin, and back panels become white while keeping dark ink outlines.
			expect(shellWhite, path).toBeGreaterThan(1400);
			expect(shellInk, path).toBeGreaterThan(100);
		}
	});
});
