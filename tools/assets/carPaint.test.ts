// Car colours (#358): only the body paint of the baked kits is ever tagged for
// a tint (src/core/city/carPaint.ts), read off the committed glbs.
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { bodyWeights, isCarItem, lampWeights, paintTags } from '../../src/core/city/carPaint';
import { SLOT_ATTRIBUTE, slotOf } from '../../src/core/city/slots';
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

	it('finds every near car’s lamps (#807): at both ends, small, never its body paint', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const offenders: string[] = [];
		let checked = 0;
		for (const kit of ['car1', 'car2', 'car3', 'car4', 'suv']) {
			const doc = await io.read(`public/assets/kits/${kit}/scene.glb`);
			for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
				const mesh = node.getMesh();
				if (!mesh) continue;
				const item = `${kit}/${mesh.getName()}` as ItemRef;
				if (!isCarItem(item) || item.endsWith('.far')) continue;
				checked++;
				let lamps = 0,
					total = 0,
					front = 0,
					rear = 0;
				for (const p of mesh.listPrimitives()) {
					const C = p.getAttribute('COLOR_0')!.getArray()!;
					const P = p.getAttribute('POSITION')!.getArray()!;
					const UV = p.getAttribute('TEXCOORD_0')?.getArray() ?? null;
					const body = bodyWeights(item, UV, C);
					const lamp = lampWeights(item, UV, C);
					let reach = 0;
					for (let i = 2; i < P.length; i += 3) reach = Math.max(reach, Math.abs(P[i]!));
					for (let i = 0; i < lamp.length; i++) {
						total++;
						if (!lamp[i]) continue;
						lamps++;
						if (body[i]) offenders.push(`${item}: a lamp is body paint`);
						const z = P[i * 3 + 2]!;
						if (z > reach * 0.6) front++;
						if (z < -reach * 0.6) rear++;
					}
				}
				if (!front || !rear) offenders.push(`${item}: lamps front ${front}, rear ${rear}`);
				if (lamps > total * 0.08) offenders.push(`${item}: ${lamps}/${total} tagged lamps`);
			}
		}
		expect(offenders).toEqual([]);
		expect(checked).toBe(5);
	});
});

/**
 * River City's cars (#1044): every item (shut, door open, far hull) read off
 * the committed kit, its tags as the game reads them (paintTags, from the baked
 * slots and vertex alpha): the body slot found and only it tinted (never glass,
 * a tyre or a lamp), the taxi untinted, an accent where the pack has one, and
 * the near cars' lamps at both ends.
 */
describe('River City’s cars on the baked kit (#1044)', () => {
	const ITEMS = ['hatch', 'ev', 'classic', 'sedan', 'taxi', 'van'];
	const WITH_ACCENT = new Set(['ev', 'classic', 'taxi', 'van']);

	it('tints the body slot only, finds every accent and lamp, and leaves the taxi yellow', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const doc = await io.read('public/assets/kits/rivercars/scene.glb');
		const offenders: string[] = [];
		const seen = new Set<string>();
		for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
			const mesh = node.getMesh()!;
			const item = `rivercars/${mesh.getName()}` as ItemRef;
			seen.add(mesh.getName());
			expect(isCarItem(item), item).toBe(true);
			const base = mesh.getName().split('.')[0]!;
			const far = item.endsWith('.far');
			let body = 0,
				accent = 0,
				front = 0,
				rear = 0,
				total = 0;
			for (const p of mesh.listPrimitives()) {
				const C = p.getAttribute('COLOR_0')!.getArray()!;
				const P = p.getAttribute('POSITION')!.getArray()!;
				const S = p.getAttribute(SLOT_ATTRIBUTE)?.getArray() ?? null;
				const n = P.length / 3;
				if (!S) offenders.push(`${item}: no slots baked`);
				const tags = paintTags(item, null, C, S, n)!;
				let reach = 0;
				for (let i = 2; i < P.length; i += 3) reach = Math.max(reach, Math.abs(P[i]!));
				for (let i = 0; i < n; i++) {
					total++;
					const slot = slotOf(S?.[i * 2] ?? 0);
					if (slot === 'accent') accent++;
					const luma = 0.299 * C[i * 4]! + 0.587 * C[i * 4 + 1]! + 0.114 * C[i * 4 + 2]!;
					if (tags[i] === 1) {
						body++;
						if (slot !== 'body') offenders.push(`${item}: a ${slot ?? 'plain'} vertex tinted`);
						if (C[i * 4 + 3]! < 0.5) offenders.push(`${item}: a lamp tinted`);
						if (luma < 0.12) offenders.push(`${item}: a tyre-dark vertex tinted`);
					}
					if (tags[i] === -1) {
						const z = P[i * 3 + 2]!;
						if (z > reach * 0.6) front++;
						if (z < -reach * 0.6) rear++;
					}
				}
			}
			if (base === 'taxi' && body) offenders.push(`${item}: the taxi tinted`);
			if (base !== 'taxi' && !body) offenders.push(`${item}: no body found`);
			if (body > total * 0.7) offenders.push(`${item}: most of it tinted`);
			if (!far && WITH_ACCENT.has(base) && !accent) offenders.push(`${item}: no accent`);
			if (!far && (!front || !rear)) offenders.push(`${item}: lamps front ${front}, rear ${rear}`);
		}
		expect(offenders).toEqual([]);
		expect([...seen].sort()).toEqual(ITEMS.flatMap((i) => [i, `${i}.open`, `${i}.far`]).sort());
	});
});
