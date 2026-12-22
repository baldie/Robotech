// Every manifest triangle count is what the written mesh holds (#1374).
//
// The kit bake counted before Draco encoded, and Draco drops degenerate faces:
// prefabs' manifest said 73,542 where its blob holds 73,534, so the test that
// rebakes a kit and the one that reads its mesh could not both pass. Here the
// bake's emit step meets a mesh with faces Draco drops, and every committed
// manifest (kits.json, sealed.json, manifest.json) is held to its own bytes.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { bakedGlb, bakedItems, shipsModel } from '../../src/core/city/kitMeshes.checks';
import type { KitId } from '../../src/core/city/kits';
import { unseal } from '../../src/core/sealed';
import { emittedTriangles, glbJson, rootTriangles, writtenJson } from './emitted';
import { emitKit, readKitsManifest } from './kit';
import type { ManifestEntry } from './manifest';
import { createIO } from './run';
import { countTriangles } from './stages';
import { readSealedManifest, SEALED_DIR } from './sealed';

const PUBLIC = resolve(fileURLToPath(import.meta.url), '../../../public/assets');

let io: NodeIO;
beforeAll(async () => {
	io = await createIO();
});

/** A node holding one triangle list: a unit square's two good faces, then `extra`. */
function square(
	doc: Document,
	name: string,
	extra: { pos: number[]; uv: number[]; idx: number[] }
) {
	const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
	const pos = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, ...extra.pos];
	const uv = [0, 0, 1, 0, 0, 1, 1, 1, ...extra.uv];
	const prim = doc
		.createPrimitive()
		.setAttribute(
			'POSITION',
			doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer)
		)
		.setAttribute(
			'TEXCOORD_0',
			doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buffer)
		)
		.setIndices(
			doc
				.createAccessor()
				.setType('SCALAR')
				.setArray(new Uint16Array([0, 1, 2, 1, 3, 2, ...extra.idx]))
				.setBuffer(buffer)
		);
	return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}

describe("the kit bake's emit step", () => {
	it('counts what it wrote, after Draco drops the degenerate faces', async () => {
		const doc = new Document();
		const scene = doc.createScene();
		// A face with a repeated corner.
		scene.addChild(square(doc, 'repeated', { pos: [], uv: [], idx: [0, 0, 1] }));
		// A face with two corners in one place, a UV seam apart; under a parent, as a part.
		const parent = doc.createNode('seam');
		parent.addChild(square(doc, 'seam-part', { pos: [0, 0, 0], uv: [0.5, 0.5], idx: [0, 4, 1] }));
		scene.addChild(parent);
		expect(countTriangles(doc)).toBe(6);

		const { glb, triangles, items } = await emitKit(io, doc);

		// Read back by hand: the indices accessors as written.
		const j = JSON.parse(
			new TextDecoder().decode(
				glb.subarray(20, 20 + new DataView(glb.buffer, glb.byteOffset).getUint32(12, true))
			)
		) as { meshes: { primitives: { indices: number }[] }[]; accessors: { count: number }[] };
		const written = j.meshes.map((m) => j.accessors[m.primitives[0]!.indices]!.count / 3);
		expect(written).toEqual([2, 2]);
		expect(triangles).toBe(4);
		expect(items).toEqual([2, 2]);
	});

	it('reads a written .gltf as it reads a .glb', async () => {
		const doc = new Document();
		doc.createScene().addChild(square(doc, 'a', { pos: [], uv: [], idx: [] }));
		const glb = await io.writeBinary(doc);
		const json = (await io.writeJSON(doc)).json;
		expect(emittedTriangles(json)).toBe(emittedTriangles(glbJson(glb)));
		expect(rootTriangles(json)).toEqual([2]);
	});
});

describe('every committed manifest counts its own mesh', () => {
	it('kits.json: each kit and each item, as the game reads its mesh', async () => {
		const bad: string[] = [];
		for (const entry of await readKitsManifest(PUBLIC)) {
			const id = entry.id as KitId;
			if (!shipsModel(id)) continue;
			const held = emittedTriangles(glbJson(await bakedGlb(id)));
			if (held !== entry.triangles)
				bad.push(`${id}: ${entry.triangles} in kits.json, ${held} in its mesh`);
			const items = await bakedItems(id);
			for (const item of entry.items) {
				const mesh = items.get(`${id}/${item.id}` as never)?.triangles;
				if (mesh !== item.triangles)
					bad.push(`${id}/${item.id}: ${item.triangles} in kits.json, ${mesh} in its mesh`);
			}
		}
		expect(bad).toEqual([]);
	});

	it("sealed.json: each sealed model's runtime, as its blob opens", async () => {
		const bad: string[] = [];
		for (const entry of await readSealedManifest(PUBLIC)) {
			const blob = new Uint8Array(readFileSync(join(PUBLIC, SEALED_DIR, entry.id, entry.file)));
			const held = emittedTriangles(glbJson(await unseal(blob, entry.id)));
			if (held !== entry.runtime.triangles)
				bad.push(`${entry.id}: ${entry.runtime.triangles} in sealed.json, ${held} in its blob`);
		}
		expect(bad).toEqual([]);
	});

	it("manifest.json: each model variant's written file", async () => {
		const entries = JSON.parse(
			readFileSync(join(PUBLIC, 'manifest.json'), 'utf8')
		) as ManifestEntry[];
		const bad: string[] = [];
		for (const entry of entries) {
			const model = entry.outputs.find((o) => /\.(glb|gltf)$/i.test(o));
			if (!model) continue;
			const held = emittedTriangles(
				await writtenJson(join(PUBLIC, entry.id, entry.variant, model))
			);
			if (held !== entry.triangles)
				bad.push(
					`${entry.id}/${entry.variant}: ${entry.triangles} in manifest.json, ${held} written`
				);
		}
		expect(bad).toEqual([]);
	});
});
