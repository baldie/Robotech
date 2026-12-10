import { NodeIO, type Document } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { OUTPUT, rig, SOURCE } from './rig';
import { PILOT_JOINTS } from './skeleton';

const prim = (doc: Document) => doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
const array = (doc: Document, s: string) => [...prim(doc).getAttribute(s)!.getArray()!];

describe('the rigged TRELLIS pilot (#649)', async () => {
	const made = await rig(new Uint8Array(readFileSync(SOURCE)));
	const committed = await new NodeIO().read(OUTPUT);

	it('is what tools/pilot/rig.ts makes from David’s model: re-run it after changing either', async () => {
		for (const s of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'])
			expect(array(committed, s), s).toEqual(array(made, s));
		expect([...prim(committed).getIndices()!.getArray()!]).toEqual([
			...prim(made).getIndices()!.getArray()!
		]);
		const ibm = (d: Document) => [
			...d.getRoot().listSkins()[0]!.getInverseBindMatrices()!.getArray()!
		];
		expect(ibm(committed)).toEqual(ibm(made));
		// The atlas, by its pixels: PNG bytes may differ between zlib builds.
		const pixels = async (d: Document) =>
			sharp(Buffer.from(d.getRoot().listTextures()[0]!.getImage()!)).raw().toBuffer();
		const [a, b] = await Promise.all([pixels(committed), pixels(made)]);
		expect(a.length).toBe(b.length);
		let diff = 0;
		for (let i = 0; i < a.length; i++) diff += Math.abs(a[i]! - b[i]!);
		expect(diff / a.length).toBeLessThan(0.5);
	});

	it('weights every vertex, to at most four joints, summing to one', () => {
		const w = array(made, 'WEIGHTS_0');
		const j = array(made, 'JOINTS_0');
		for (let v = 0; v < w.length; v += 4) {
			expect(w[v]! + w[v + 1]! + w[v + 2]! + w[v + 3]!).toBeCloseTo(1, 5);
			for (let k = 0; k < 4; k++) expect(j[v + k]!).toBeLessThan(PILOT_JOINTS.length);
		}
	});

	it('puts the helmet on the head and the soles on the feet', () => {
		const p = array(made, 'POSITION');
		const w = array(made, 'WEIGHTS_0');
		const j = array(made, 'JOINTS_0');
		const main = (v: number) => PILOT_JOINTS[j[v * 4]!];
		for (let v = 0; v < p.length / 3; v++) {
			const y = p[v * 3 + 1]!;
			if (y > 1.6) expect(main(v), `vertex ${v} at ${y}`).toBe('head');
			if (y < 0.02) {
				expect(main(v)).toMatch(/^foot_/);
				expect(w[v * 4]).toBeCloseTo(1, 5);
			}
		}
	});

	it('stays inside a phone’s share: about 12k triangles, one draw, one 1024 atlas', async () => {
		expect(prim(made).getIndices()!.getCount() / 3).toBeLessThan(14_000);
		expect(made.getRoot().listMaterials()).toHaveLength(1);
		const meta = await sharp(Buffer.from(made.getRoot().listTextures()[0]!.getImage()!)).metadata();
		expect([meta.width, meta.height]).toEqual([1024, 1024]);
	});
});
