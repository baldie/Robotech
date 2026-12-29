import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import suitPaint from '../../../tools/pilot/suitPaint.json';
import {
	CYCLONE_PAINT,
	cycloneFairingParts,
	randArmourParts,
	randJointMode,
	recolorCyclonePaint
} from './cyclonePaint';

const hexToRgb = (hex: string): [number, number, number] => [
	parseInt(hex.slice(1, 3), 16) / 255,
	parseInt(hex.slice(3, 5), 16) / 255,
	parseInt(hex.slice(5, 7), 16) / 255
];

describe('Cyclone and armour pale blue-green paint (#3408)', () => {
	it('matches the Earth rider lowerBody colour from #3401 exactly', () => {
		const lower = hexToRgb(suitPaint.lowerBody);
		expect(CYCLONE_PAINT.plate[0]).toBeCloseTo(lower[0], 4);
		expect(CYCLONE_PAINT.plate[1]).toBeCloseTo(lower[1], 4);
		expect(CYCLONE_PAINT.plate[2]).toBeCloseTo(lower[2], 4);
	});

	it('leaves untouched vertices (mode 0) unchanged', () => {
		const teal = [48 / 255, 96 / 255, 128 / 255] as const;
		expect(recolorCyclonePaint(teal, 0)).toEqual(teal);
	});

	it('turns Cyclone fairing teal panels pale blue-green while preserving dark panels, metal and lamps', () => {
		// Saturated teal fairing -> pale blue-green (blue > red, green > red, clearly pale)
		const [pr, pg, pb] = recolorCyclonePaint([48 / 255, 96 / 255, 128 / 255], 1);
		expect(pr).toBeGreaterThan(0.65);
		expect(pg).toBeGreaterThan(pr + 0.08);
		expect(pb).toBeGreaterThan(pg);

		// Dark charcoal panel stays dark
		const dark = [32 / 255, 48 / 255, 48 / 255] as const;
		expect(recolorCyclonePaint(dark, 1)).toEqual(dark);

		// Neutral silver trim stays neutral
		const silver = [160 / 255, 160 / 255, 160 / 255] as const;
		expect(recolorCyclonePaint(silver, 1)).toEqual(silver);

		// Yellow, red and green lamps stay untouched
		const yellow = [245 / 255, 240 / 255, 10 / 255] as const;
		const red = [210 / 255, 25 / 255, 25 / 255] as const;
		const green = [30 / 255, 180 / 255, 40 / 255] as const;
		expect(recolorCyclonePaint(yellow, 1)).toEqual(yellow);
		expect(recolorCyclonePaint(red, 1)).toEqual(red);
		expect(recolorCyclonePaint(green, 1)).toEqual(green);
	});

	it('remaps every rand-cyclone armour palette colour while keeping accents, blade, gun panel and head intact', () => {
		// Main armour BLUE and upper-arm SKY both map to CYCLONE_PAINT.plate
		const blue = recolorCyclonePaint([110 / 255, 124 / 255, 184 / 255], 4);
		const sky = recolorCyclonePaint([174 / 255, 197 / 255, 241 / 255], 4);
		for (const out of [blue, sky]) {
			expect(out[0]).toBeCloseTo(CYCLONE_PAINT.plate[0], 2);
			expect(out[1]).toBeCloseTo(CYCLONE_PAINT.plate[1], 2);
			expect(out[2]).toBeCloseTo(CYCLONE_PAINT.plate[2], 2);
		}

		// AO-shaded BLUE preserves AO ratio without shifting hue
		const shaded = recolorCyclonePaint(
			[(110 * 0.65) / 255, (124 * 0.65) / 255, (184 * 0.65) / 255],
			4
		);
		expect(shaded[0]).toBeCloseTo(CYCLONE_PAINT.plate[0] * 0.65, 2);
		expect(shaded[1]).toBeCloseTo(CYCLONE_PAINT.plate[1] * 0.65, 2);
		expect(shaded[2]).toBeCloseTo(CYCLONE_PAINT.plate[2] * 0.65, 2);

		// Chest ICE -> near-white #deeeeb
		const ice = recolorCyclonePaint([179 / 255, 202 / 255, 222 / 255], 2);
		expect(ice[0]).toBeCloseTo(CYCLONE_PAINT.ice[0], 2);
		expect(ice[1]).toBeCloseTo(CYCLONE_PAINT.ice[1], 2);
		expect(ice[2]).toBeCloseTo(CYCLONE_PAINT.ice[2], 2);

		// Thigh WHITE -> warm near-white #eef1eb
		const white = recolorCyclonePaint([234 / 255, 238 / 255, 252 / 255], 3);
		expect(white[0]).toBeCloseTo(CYCLONE_PAINT.white[0], 2);
		expect(white[1]).toBeCloseTo(CYCLONE_PAINT.white[1], 2);
		expect(white[2]).toBeCloseTo(CYCLONE_PAINT.white[2], 2);

		// Forearm / pack LAVENDER -> neutral light grey #b6bec0
		for (const mode of [5, 6, 7]) {
			const lav = recolorCyclonePaint([187 / 255, 195 / 255, 228 / 255], mode);
			expect(lav[0]).toBeCloseTo(CYCLONE_PAINT.lightGrey[0], 2);
			expect(lav[1]).toBeCloseTo(CYCLONE_PAINT.lightGrey[1], 2);
			expect(lav[2]).toBeCloseTo(CYCLONE_PAINT.lightGrey[2], 2);
		}

		// Pack TAN (block behind head) -> dark grey #3e4146
		const tan = recolorCyclonePaint([215 / 255, 192 / 255, 169 / 255], 7);
		expect(tan[0]).toBeCloseTo(CYCLONE_PAINT.behindHead[0], 2);
		expect(tan[1]).toBeCloseTo(CYCLONE_PAINT.behindHead[1], 2);
		expect(tan[2]).toBeCloseTo(CYCLONE_PAINT.behindHead[2], 2);

		// Blue-black RUBBER / SUIT / GUNMETAL lose their blue cast
		const rubber = recolorCyclonePaint([28 / 255, 31 / 255, 52 / 255], 7);
		expect(rubber[2] - rubber[0]).toBeLessThan(0.03);
		expect(Math.max(...rubber)).toBeLessThan(0.18);

		// Red kneecaps, yellow marks, steel blade, and dark-brown gun panel stay intact
		const red = [174 / 255, 66 / 255, 49 / 255] as const;
		const yellow = [242 / 255, 226 / 255, 84 / 255] as const;
		const steel = [217 / 255, 232 / 255, 239 / 255] as const;
		const panel = [93 / 255, 62 / 255, 50 / 255] as const;
		expect(recolorCyclonePaint(red, 4)).toEqual(red);
		expect(recolorCyclonePaint(yellow, 4)).toEqual(yellow);
		expect(recolorCyclonePaint(steel, 6)).toEqual(steel);
		expect(recolorCyclonePaint(panel, 5)).toEqual(panel);

		// Head joint maps to mode 0 so EarthHelmetPlugin (#3685) owns it
		expect(randJointMode('head')).toBe(0);
	});

	it('separates every triangle cleanly on the shipped cyclone and rand-cyclone GLBs', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});

		// 1. Shipped Cyclone GLB
		{
			const doc = await io.read('public/assets/cyclone/slice/cyclone.glb');
			const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
			const uvs = prim.getAttribute('TEXCOORD_0')!.getArray()!;
			const indices = prim.getIndices()!.getArray()!;
			const tags = cycloneFairingParts(uvs);
			const tex = prim.getMaterial()!.getBaseColorTexture()!.getImage()!;
			const { data, info } = await sharp(Buffer.from(tex))
				.removeAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });

			let mixed = 0;
			let paleFairing = 0;
			let untouchedOther = 0;
			let keptDarkOrAccent = 0;

			for (let t = 0; t < indices.length; t += 3) {
				const a = indices[t]!;
				const b = indices[t + 1]!;
				const c = indices[t + 2]!;
				if (tags[a] !== tags[b] || tags[b] !== tags[c]) {
					mixed++;
					continue;
				}
				const mode = tags[a]!;
				if (mode === 0) {
					untouchedOther++;
					continue;
				}
				const cu = (uvs[a * 2]! + uvs[b * 2]! + uvs[c * 2]!) / 3;
				const cv = (uvs[a * 2 + 1]! + uvs[b * 2 + 1]! + uvs[c * 2 + 1]!) / 3;
				const px = Math.min(info.width - 1, Math.max(0, Math.floor(cu * info.width)));
				const py = Math.min(info.height - 1, Math.max(0, Math.floor(cv * info.height)));
				const o = (py * info.width + px) * 3;
				const src: [number, number, number] = [
					data[o]! / 255,
					data[o + 1]! / 255,
					data[o + 2]! / 255
				];
				const [nr, ng, nb] = recolorCyclonePaint(src, mode);
				if (nr > 0.55 && ng > nr + 0.06 && nb > ng) paleFairing++;
				else keptDarkOrAccent++;
			}

			expect(mixed).toBe(0);
			expect(untouchedOther).toBeGreaterThan(19_000);
			expect(paleFairing).toBeGreaterThan(8_000);
			expect(keptDarkOrAccent).toBeGreaterThan(1_000);
		}

		// 2. Shipped rand-cyclone GLB
		{
			const doc = await io.read('public/assets/rand-cyclone/earth/rand.glb');
			const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
			const uvs = prim.getAttribute('TEXCOORD_0')!.getArray()!;
			const indices = prim.getIndices()!.getArray()!;
			const joints = prim.getAttribute('JOINTS_0')!.getArray()!;
			const weights = prim.getAttribute('WEIGHTS_0')!.getArray()!;
			const boneModes = new Map(
				doc
					.getRoot()
					.listSkins()[0]!
					.listJoints()
					.map((j, i) => [i, randJointMode(j.getName())] as const)
			);
			const tags = randArmourParts(joints, weights, boneModes);
			const tex = prim.getMaterial()!.getBaseColorTexture()!.getImage()!;
			const { data, info } = await sharp(Buffer.from(tex))
				.removeAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });

			let mixed = 0;
			let headUntouched = 0;
			let palePlates = 0;
			let neutralPackOrArms = 0;
			let darkBehindHead = 0;
			let redOrYellowAccents = 0;
			let steelBlade = 0;

			for (let t = 0; t < indices.length; t += 3) {
				const a = indices[t]!;
				const b = indices[t + 1]!;
				const c = indices[t + 2]!;
				if (tags[a] !== tags[b] || tags[b] !== tags[c]) {
					mixed++;
					continue;
				}
				const mode = tags[a]!;
				if (mode === 0) {
					headUntouched++;
					continue;
				}
				const cu = (uvs[a * 2]! + uvs[b * 2]! + uvs[c * 2]!) / 3;
				const cv = (uvs[a * 2 + 1]! + uvs[b * 2 + 1]! + uvs[c * 2 + 1]!) / 3;
				const px = Math.min(info.width - 1, Math.max(0, Math.floor(cu * info.width)));
				const py = Math.min(info.height - 1, Math.max(0, Math.floor(cv * info.height)));
				const o = (py * info.width + px) * 3;
				const src: [number, number, number] = [
					data[o]! / 255,
					data[o + 1]! / 255,
					data[o + 2]! / 255
				];
				const [nr, ng, nb] = recolorCyclonePaint(src, mode);
				if (mode === 7 && src[0] > src[2] + 0.08 && src[0] > 0.4) {
					expect(Math.max(nr, ng, nb)).toBeLessThan(0.35);
					darkBehindHead++;
				} else if (
					mode === 6 &&
					src[1] / Math.max(src[2], 0.001) > 0.94 &&
					Math.max(...src) > 0.7
				) {
					expect(nr).toBeCloseTo(src[0], 2);
					steelBlade++;
				} else if (
					(mode === 4 || mode === 2) &&
					(src[0] - src[1] > 0.2 || (src[0] > 0.7 && src[1] > 0.65 && src[2] < 0.5))
				) {
					expect(nr).toBeCloseTo(src[0], 2);
					redOrYellowAccents++;
				} else if (
					(mode === 4 || mode === 2 || mode === 3) &&
					nr > 0.4 &&
					ng > nr + 0.04 &&
					nb >= ng
				) {
					palePlates++;
				} else if (
					(mode === 5 || mode === 6 || mode === 7) &&
					nr > 0.4 &&
					Math.abs(nb - nr) < 0.08
				) {
					neutralPackOrArms++;
				}
			}

			expect(mixed).toBe(0);
			expect(headUntouched).toBeGreaterThan(1_000);
			expect(palePlates).toBeGreaterThan(7_500);
			expect(neutralPackOrArms).toBeGreaterThan(5_000);
			expect(darkBehindHead).toBeGreaterThan(40);
			expect(redOrYellowAccents).toBeGreaterThan(350);
			expect(steelBlade).toBeGreaterThan(200);
		}
	});
});
