// The white and red Veritechs (#4281) as the game loads them: their size, their three
// materials, and every pixel of their paint in each seat's colour.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Scene } from '@babylonjs/core/scene';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { SEAT_COLOURS } from '../../core/livery/colours';
import {
	accentCraft,
	accentLinearRgb,
	craftAccentOf,
	RED_TRIM,
	RED_TRIM_PAINT,
	redTrimIn
} from '../craftAccent';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { createVf1jModel, loadVf1j, vf1jUrl, type Vf1jShape } from './vf1jModel';

const SHAPES = ['fighter', 'battloid'] as const;
const file = (shape: Vf1jShape) => `public${vf1jUrl(shape)}`;
const open: Scene[] = [];
afterAll(() => open.forEach((scene) => scene.getEngine().dispose()));

async function made(shape: Vf1jShape, colour: string | null) {
	// Its decoders, and files read from disk.
	await loadInBabylon(file(shape));
	const scene = new Scene(new NullEngine());
	open.push(scene);
	const from = await loadVf1j(scene, shape, file(shape));
	const model = createVf1jModel(scene, from, shape, colour);
	return {
		scene,
		from,
		model,
		mesh: (end: string) => model.meshes.find((m) => m.name.endsWith(end))!
	};
}

const linear = Array.from({ length: 256 }, (_, v) => {
	const c = v / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Every colour on the shipped sheet of the paint that changes, linear, each once with how many pixels have it. */
async function sheet(shape: Vf1jShape) {
	const glb = readFileSync(file(shape));
	const length = glb.readUInt32LE(12);
	const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as {
		materials: { name: string; pbrMetallicRoughness: { baseColorTexture: { index: number } } }[];
		textures: { source?: number; extensions?: Record<string, { source: number }> }[];
		images: { bufferView: number }[];
		bufferViews: { byteOffset?: number; byteLength: number }[];
	};
	const paint = json.materials.find((m) => m.name === RED_TRIM_PAINT)!;
	const texture = json.textures[paint.pbrMetallicRoughness.baseColorTexture.index]!;
	const image = json.images[(texture.extensions?.EXT_texture_webp ?? texture).source!]!;
	const { byteOffset = 0, byteLength } = json.bufferViews[image.bufferView]!;
	const start = 20 + length + 8 + byteOffset;
	const pixels = await sharp(glb.subarray(start, start + byteLength))
		.removeAlpha()
		.raw()
		.toBuffer();
	const count = new Map<number, number>();
	for (let i = 0; i < pixels.length; i += 3) {
		const key = (pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!;
		count.set(key, (count.get(key) ?? 0) + 1);
	}
	return [...count].map(([key, n]) => ({
		n,
		rgb: [linear[key >> 16]!, linear[(key >> 8) & 255]!, linear[key & 255]!] as const
	}));
}
const redness = ([r, g, b]: readonly [number, number, number]) =>
	(r - Math.max(g, b)) / Math.max(r, 1e-4);
const isRed = (c: readonly [number, number, number]) => c[0] > 0.1 && redness(c) > 0.85;
const isPlain = (c: readonly [number, number, number]) => redness(c) <= RED_TRIM.from;

describe.each(SHAPES)('the white and red Veritech, %s (#4281)', (shape) => {
	it('is the size of the real one, in three draws, lit and shadowed as the game’s craft are', async () => {
		const { scene, model, mesh } = await made(shape, null);
		expect(model.meshes).toHaveLength(3);
		const at = mesh('paint').getVerticesData(VertexBuffer.PositionKind)!;
		const span = (axis: number) => {
			let [lo, hi] = [Infinity, -Infinity];
			for (let i = axis; i < at.length; i += 3)
				[lo, hi] = [Math.min(lo, at[i]!), Math.max(hi, at[i]!)];
			return [lo, hi] as const;
		};
		if (shape === 'fighter') expect(span(2)[1] - span(2)[0]).toBeCloseTo(14.23, 1);
		else {
			expect(span(1)[0]).toBeCloseTo(0, 1);
			expect(span(1)[1]).toBeCloseTo(16.24, 1);
		}
		expect(isCraftCel(mesh('paint').material)).toBe(true);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('changes only its paint, in every seat’s colour: never its lamps, nozzles or glass', async () => {
		const { from, model, mesh } = await made(shape, null);
		expect(craftAccentOf(mesh('paint').material)).toBeNull();
		for (const { hex } of SEAT_COLOURS) {
			accentCraft(model.meshes, hex);
			expect(craftAccentOf(mesh('paint').material)).toBe(hex);
			expect(craftAccentOf(mesh('glass').material)).toBeNull();
			expect(craftAccentOf(mesh('lamps').material)).toBeNull();
		}
		accentCraft(model.meshes, null);
		expect(craftAccentOf(mesh('paint').material)).toBeNull();
		// Nor as the file has them, before the preview makes its lamps a light of their own.
		accentCraft(from.meshes, '#2f6fe0');
		const changed = from.materials.filter((m) => craftAccentOf(m)).map((m) => m.name);
		expect(from.materials.map((m) => m.name).sort()).toEqual([
			'Vf1jGlass',
			'Vf1jLamps',
			RED_TRIM_PAINT
		]);
		expect(changed).toEqual([RED_TRIM_PAINT]);
		expect(from.materials.every((m) => m instanceof PBRMaterial)).toBe(true);
	});

	it('turns its red to each seat’s colour, with no red left and nothing else touched', async () => {
		const colours = await sheet(shape);
		const all = colours.reduce((sum, c) => sum + c.n, 0);
		const share = (of: typeof colours) => of.reduce((sum, c) => sum + c.n, 0) / all;
		const red = colours.filter((c) => isRed(c.rgb));
		const plain = colours.filter((c) => isPlain(c.rgb));
		expect(share(red)).toBeGreaterThan(0.02);
		expect(share(plain)).toBeGreaterThan(0.5);
		for (const { name, hex } of SEAT_COLOURS) {
			const accent = accentLinearRgb(hex)!;
			for (const { rgb } of plain) expect(redTrimIn(rgb, accent)).toEqual([...rgb]);
			// The trim is the seat's colour, as light or dark as the red was there.
			let worst = 0;
			for (const { rgb } of red) {
				const [r, g, b] = redTrimIn(rgb, accent);
				const shade = rgb[0] / RED_TRIM.red;
				const off = [r - accent[0] * shade, g - accent[1] * shade, b - accent[2] * shade];
				worst = Math.max(worst, ...off.map(Math.abs));
			}
			expect(worst, name).toBeLessThan(0.12);
			// No pixel, edges of a stripe included, is still redder than the new colour is.
			if (name === 'red') continue;
			const most = Math.max(redness(accent), 0) + 0.13;
			const left = colours.filter((c) => {
				const now = redTrimIn(c.rgb, accent);
				return now[0] > 0.02 && redness(now) > most;
			});
			expect(share(left), name).toBeLessThan(0.0005);
		}
	});
});
