// Car colours (#358): only the body paint of the baked kit is ever tagged for
// a tint (src/core/city/carPaint.ts), read off the committed glb.
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { isCarItem, paintTags, wheelVertices } from '../../src/core/city/carPaint';
import { SLOT_ATTRIBUTE, slotOf } from '../../src/core/city/slots';
import type { ItemRef } from '../../src/core/city/kits';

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
				const tags = paintTags(item, C, S, n)!;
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

	it('finds each car’s wheels (#1335): four on a near car, the far hull’s two axle boxes, nothing above them', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const doc = await io.read('public/assets/kits/rivercars/scene.glb');
		const offenders: string[] = [];
		for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
			const mesh = node.getMesh()!;
			const item = mesh.getName();
			let pieces = 0;
			for (const p of mesh.listPrimitives()) {
				const P = p.getAttribute('POSITION')!.getArray()!;
				const I = p.getIndices()!.getArray()!;
				// A corner per vertex, as the game lays a kit out (render/city/kitView).
				const corners = new Float32Array(I.length * 3);
				for (let k = 0; k < I.length; k++)
					for (let j = 0; j < 3; j++) corners[k * 3 + j] = P[I[k]! * 3 + j]!;
				const w = wheelVertices(corners, I.length);
				// Wheels as pieces: separated along x and z by the car's middle.
				const quads = new Set<string>();
				for (let k = 0; k < I.length; k++) {
					if (!w[k]) continue;
					const y = corners[k * 3 + 1]!;
					if (y > 0.9) offenders.push(`${item}: a wheel vertex ${y.toFixed(2)} m up`);
					quads.add(`${Math.sign(corners[k * 3]!)}${Math.sign(corners[k * 3 + 2]!)}`);
				}
				pieces += quads.size;
				const all = [...w].filter(Boolean).length;
				// The far hull is three boxes, two of them its axles.
				if (all > I.length * (item.endsWith('.far') ? 0.5 : 0.3))
					offenders.push(`${item}: ${all} of ${I.length} wheel vertices`);
			}
			// A near car: one in each corner; the far hull's axle boxes span its width.
			if (pieces !== 4) offenders.push(`${item}: wheels in ${pieces} corners`);
		}
		expect(offenders).toEqual([]);
	});
});
