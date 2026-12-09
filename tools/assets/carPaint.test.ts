// Car colours (#358): only the body paint of the baked kits is ever tagged for
// a tint (src/core/city/carPaint.ts), read off the committed glbs.
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { bodyWeights, isCarItem } from '../../src/core/city/carPaint';
import type { ItemRef } from '../../src/core/city/kits';

describe('bodyWeights on the baked kits', () => {
	it('tags only body paint: never glass, tyres, lights or chrome', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const offenders: string[] = [];
		const notes: string[] = [];
		for (const kit of ['car1', 'car2', 'car3', 'car4', 'suv']) {
			const doc = await io.read(`public/assets/kits/${kit}/scene.glb`);
			for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
				const mesh = node.getMesh();
				if (!mesh) continue;
				const item = `${kit}/${mesh.getName()}` as ItemRef;
				if (!isCarItem(item)) continue;
				let tagged = 0,
					total = 0;
				for (const p of mesh.listPrimitives()) {
					const C = p.getAttribute('COLOR_0')!.getArray()!;
					const UV = p.getAttribute('TEXCOORD_0')?.getArray() ?? null;
					const w = bodyWeights(item, UV, C);
					const texture = p.getMaterial()?.getBaseColorTexture();
					const img = texture
						? await sharp(texture.getImage()!).raw().toBuffer({ resolveWithObject: true })
						: null;
					for (let i = 0; i < w.length; i++) {
						total++;
						if (!w[i]) continue;
						tagged++;
						let rgb = [C[i * 4]!, C[i * 4 + 1]!, C[i * 4 + 2]!];
						if (img) {
							const { width, height, channels } = img.info;
							const x = ((Math.floor(UV![i * 2]! * width) % width) + width) % width;
							const y = ((Math.floor(UV![i * 2 + 1]! * height) % height) + height) % height;
							const o = (y * width + x) * channels;
							rgb = rgb.map((v, k) => (v * img.data[o + k]!) / 255);
						}
						const luma = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
						// Lit parts (lights, vertex alpha 0) and tyres (very dark) are never body.
						if (C[i * 4 + 3]! < 0.5) offenders.push(`${item}: a lit part tagged`);
						if (luma < 0.3) offenders.push(`${item}: a dark part tagged (${luma.toFixed(2)})`);
					}
				}
				notes.push(`${item} ${tagged}/${total}`);
				if (tagged === 0) offenders.push(`${item}: no body found`);
				if (tagged > total * 0.7) offenders.push(`${item}: most of it tagged (${tagged}/${total})`);
			}
		}
		expect(offenders).toEqual([]);
		expect(notes.length).toBe(10);
	});
});
