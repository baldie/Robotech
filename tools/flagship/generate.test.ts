// The committed flagship source is what the generator makes (#155 review):
// assets:verify checks the pipeline from assets/source on, this checks the
// step before it. Geometry only; the maps' encoders are libvips's (generate.ts).
import { NodeIO } from '@gltf-transform/core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildLods, OUT } from './generate';

describe('the flagship generator', () => {
	it('makes the geometry committed in assets/source/flagship', async () => {
		const doc = await new NodeIO().read(join(OUT, 'scene.gltf'));
		const nodes = doc.getRoot().listNodes();
		for (const { name, mesh } of buildLods()) {
			const prim = nodes
				.find((n) => n.getName() === name)
				?.getMesh()
				?.listPrimitives()[0];
			expect(prim, name).toBeDefined();
			expect(Array.from(prim!.getIndices()!.getArray()!)).toEqual(mesh.indices);
			for (const [attribute, values, tolerance] of [
				['POSITION', mesh.positions, 1e-3],
				['NORMAL', mesh.normals, 1e-5],
				['TEXCOORD_0', mesh.uvs, 1e-6]
			] as const) {
				const committed = prim!.getAttribute(attribute)!.getArray()!;
				expect(committed.length, `${name} ${attribute}`).toBe(values.length);
				let worst = 0;
				for (let i = 0; i < values.length; i++)
					worst = Math.max(worst, Math.abs(committed[i]! - values[i]!));
				expect(worst, `${name} ${attribute}`).toBeLessThan(tolerance);
			}
		}
	}, 120_000);
});
