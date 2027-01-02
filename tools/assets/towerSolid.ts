// The landmark towers' baked models as triangles (#1294), for their part lists:
// `tower-parts.ts` derives them, towerParts.test holds them to the model. Reads
// the committed sealed kit (public/assets/sealed/towers), opened in memory, so
// it needs no private source.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { unseal } from '../../src/core/sealed';
import type { KitId, TowerId } from '../../src/core/city/kits';
import type { Triangles } from './section';

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets');

/** Each tower's triangles in its own frame (the pack's: front +z, ground y = 0), by item id. */
export async function towerTriangles(): Promise<Map<TowerId, Triangles>> {
	return (await kitTriangles('towers')) as Map<TowerId, Triangles>;
}

/** A committed sealed kit, opened in memory. */
export async function openKit(kit: KitId): Promise<Document> {
	const blob = new Uint8Array(readFileSync(join(PUBLIC, 'sealed', kit, 'model.bin')));
	const glb = await unseal(blob, kit);
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	return io.readBinary(glb);
}

/**
 * Each item of a committed sealed kit as triangles in its own frame, the
 * pack's (glTF: not mirrored in x as render/city/kitView draws it), by item id;
 * no coarse copies, or only those named `copy`. The Tactical City prefabs' parts are held to it
 * too (#1413, core/city/prefabs).
 */
export async function kitTriangles(
	kit: KitId,
	copy?: '.mid' | '.far'
): Promise<Map<string, Triangles>> {
	const doc = await openKit(kit);
	const out = new Map<string, Triangles>();
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
	for (const top of scene.listChildren()) {
		const name = top.getName();
		if (copy ? !name.endsWith(copy) : name.includes('.')) continue;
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
		out.set(name, new Float32Array(tris));
	}
	return out;
}
