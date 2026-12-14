// The landmark towers' baked models as triangles (#1294), for their part lists:
// `tower-parts.ts` derives them, towerParts.test holds them to the model. Reads
// the committed sealed kit (public/assets/sealed/towers), opened in memory, so
// it needs no private source.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { unseal } from '../../src/core/sealed';
import type { TowerId } from '../../src/core/city/kits';
import type { Triangles } from './section';

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets');

/** Each tower's triangles in its own frame (the pack's: front +z, ground y = 0), by item id. */
export async function towerTriangles(): Promise<Map<TowerId, Triangles>> {
	const blob = new Uint8Array(readFileSync(join(PUBLIC, 'sealed', 'towers', 'model.bin')));
	const glb = await unseal(blob, 'towers');
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.readBinary(glb);
	const out = new Map<TowerId, Triangles>();
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
	for (const top of scene.listChildren()) {
		const name = top.getName();
		if (name.includes('.')) continue;
		const tris: number[] = [];
		const walk = (n: Node) => {
			const mesh = n.getMesh();
			if (mesh) {
				const w = n.getWorldMatrix();
				for (const p of mesh.listPrimitives()) {
					if (p.getMode() !== 4) continue;
					const pos = p.getAttribute('POSITION')!;
					const idx = p.getIndices();
					const count = idx ? idx.getCount() : pos.getCount();
					const v = [0, 0, 0];
					for (let i = 0; i < count; i++) {
						pos.getElement(idx ? idx.getScalar(i) : i, v);
						tris.push(
							w[0] * v[0]! + w[4] * v[1]! + w[8] * v[2]! + w[12],
							w[1] * v[0]! + w[5] * v[1]! + w[9] * v[2]! + w[13],
							w[2] * v[0]! + w[6] * v[1]! + w[10] * v[2]! + w[14]
						);
					}
				}
			}
			for (const c of n.listChildren()) walk(c);
		};
		walk(top);
		out.set(name as TowerId, new Float32Array(tris));
	}
	return out;
}
