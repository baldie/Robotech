import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document } from '@gltf-transform/core';
import type { GLTF, NodeIO, Primitive } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { createIO } from './run';
import {
	compressGeometry,
	countPrimitives,
	countTriangles,
	resizeTextures,
	simplifyTo,
	weldVertices
} from './stages';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let io: NodeIO;
beforeAll(async () => {
	io = await createIO();
});

/** Reads a source model and welds it, which is the state simplifyTo runs on. */
async function welded(id: string): Promise<Document> {
	const doc = await io.read(join(REPO_ROOT, 'assets/source', id, 'scene.gltf'));
	await weldVertices(doc);
	return doc;
}

/**
 * sha256 of the document as a GLB. Comparing digests rather than the arrays
 * keeps a 26 MB model from exhausting the heap inside a deep-equality check.
 */
async function digest(doc: Document): Promise<string> {
	return createHash('sha256')
		.update(await io.writeBinary(doc))
		.digest('hex');
}

/** Width, height and depth of the default scene's bounding box. */
function extent(doc: Document): [number, number, number] {
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
	if (!scene) throw new Error('document has no scene');
	const bounds = getBounds(scene);
	return [0, 1, 2].map((i) => bounds.max[i]! - bounds.min[i]!) as [number, number, number];
}

/** Width, height and depth of one primitive's POSITION attribute, in local space. */
function primitiveExtent(prim: Primitive): [number, number, number] {
	const position = prim.getAttribute('POSITION');
	if (!position) throw new Error('primitive has no POSITION');
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	const element = [0, 0, 0];
	for (let i = 0; i < position.getCount(); i++) {
		position.getElement(i, element);
		for (let axis = 0; axis < 3; axis++) {
			min[axis] = Math.min(min[axis]!, element[axis]!);
			max[axis] = Math.max(max[axis]!, element[axis]!);
		}
	}
	return [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!];
}

function trianglePrimitives(doc: Document): Primitive[] {
	return doc
		.getRoot()
		.listMeshes()
		.flatMap((mesh) => mesh.listPrimitives())
		.filter((prim) => prim.getMode() === 4);
}

/** glTF draw mode 1. `Primitive.Mode.LINES` reads as possibly undefined here. */
const LINES: GLTF.MeshPrimitiveMode = 1;

/** A document with one indexed triangle-list primitive and `triangles` triangles. */
function triangleStrip(doc: Document, triangles: number): Primitive {
	const position: number[] = [];
	const indices: number[] = [];
	for (let i = 0; i < triangles; i++) {
		position.push(i, 0, 0, i, 1, 0, i + 1, 0, 0);
		indices.push(i * 3, i * 3 + 1, i * 3 + 2);
	}
	return doc
		.createPrimitive()
		.setAttribute(
			'POSITION',
			doc.createAccessor().setType('VEC3').setArray(new Float32Array(position))
		)
		.setIndices(doc.createAccessor().setArray(new Uint32Array(indices)));
}

describe('countTriangles / countPrimitives', () => {
	it('counts triangle-list primitives and ignores line primitives', () => {
		const doc = new Document();
		const mesh = doc
			.createMesh()
			.addPrimitive(triangleStrip(doc, 5))
			.addPrimitive(triangleStrip(doc, 2).setMode(LINES));
		doc.createScene().addChild(doc.createNode().setMesh(mesh));
		expect(countTriangles(doc)).toBe(5);
		expect(countPrimitives(doc)).toBe(2);
	});

	it('reports zero for a document with no meshes', () => {
		const doc = new Document();
		expect(countTriangles(doc)).toBe(0);
		expect(countPrimitives(doc)).toBe(0);
	});

	it('measures the veritech source', async () => {
		const doc = await io.read(join(REPO_ROOT, 'assets/source/veritech/scene.gltf'));
		expect(countTriangles(doc)).toBe(19669);
		expect(countPrimitives(doc)).toBe(2);
	});
});

describe('weldVertices', () => {
	it('merges identical vertices and indexes an unindexed primitive', async () => {
		const doc = new Document();
		// Two triangles that share an edge, written out as six loose vertices.
		const prim = doc.createPrimitive().setAttribute(
			'POSITION',
			doc
				.createAccessor()
				.setType('VEC3')
				.setArray(
					// prettier-ignore
					new Float32Array([
						0, 0, 0,  1, 0, 0,  0, 1, 0,
						1, 0, 0,  0, 1, 0,  1, 1, 0
					])
				)
		);
		doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
		expect(prim.getIndices()).toBeNull();
		await weldVertices(doc);
		expect(prim.getIndices()?.getCount()).toBe(6);
		expect(prim.getAttribute('POSITION')?.getCount()).toBe(4);
		expect(countTriangles(doc)).toBe(2);
	});
});

describe('simplifyTo', () => {
	it('reduces total triangles to within 10% of the target', async () => {
		const doc = await welded('meltrandi');
		const { before, after } = await simplifyTo(doc, 40_000);
		expect(before).toBe(473_542);
		expect(after).toBeGreaterThan(36_000);
		expect(after).toBeLessThan(44_000);
		expect(countTriangles(doc)).toBe(after);
	});

	it('reduces every primitive proportionally rather than collapsing small parts', async () => {
		const doc = await welded('vermillion');
		expect(countPrimitives(doc)).toBe(201);
		const before = doc
			.getRoot()
			.listMeshes()
			.flatMap((m) => m.listPrimitives())
			.map((p) => p.getIndices()?.getCount() ?? 0);
		const { after: total } = await simplifyTo(doc, 90_000);
		// The achieved total, not just the target. meshoptimizer will not take
		// this model below ~150k however the error ceiling is set: sweeping
		// SIMPLIFY_ERROR from 0.01 to 100 moves the result by 2% (152,814 ->
		// 149,809), so the limit is the mesh, not the tolerance. Asserted so a
		// change in either direction — a better simplifier or a worse one —
		// shows up here rather than in the shipped bytes.
		expect(total).toBeGreaterThan(145_000);
		expect(total).toBeLessThan(156_000);
		// Every part survives, and none is left with fewer than a dozen triangles.
		expect(countPrimitives(doc)).toBe(201);
		const after = doc
			.getRoot()
			.listMeshes()
			.flatMap((m) => m.listPrimitives())
			.map((p) => p.getIndices()?.getCount() ?? 0);
		expect(after).toHaveLength(before.length);
		expect(after.filter((n) => n === 0)).toHaveLength(0);
		expect(Math.min(...after)).toBeGreaterThanOrEqual(12);
		// A large part gives up a far bigger share than a small one.
		const biggest = before.indexOf(Math.max(...before));
		expect(after[biggest]! / before[biggest]!).toBeLessThan(0.6);
	});

	it('keeps the bounding box within 2% of the source', async () => {
		const doc = await welded('meltrandi');
		const before = extent(doc);
		await simplifyTo(doc, 40_000);
		const after = extent(doc);
		for (const axis of [0, 1, 2] as const) {
			expect(Math.abs(after[axis] - before[axis]) / before[axis]).toBeLessThan(0.02);
		}
	});

	it('keeps the bounding box within 2% on the 201-part model too', async () => {
		const doc = await welded('vermillion');
		const before = extent(doc);
		await simplifyTo(doc, 90_000);
		const after = extent(doc);
		for (const axis of [0, 1, 2] as const) {
			expect(Math.abs(after[axis] - before[axis]) / before[axis]).toBeLessThan(0.02);
		}
	});

	it('collapses no individual part of the 201-part model', async () => {
		// A scene-level box hides a part-level collapse: one part of a 201-part
		// mech folding flat moves the whole model's extents by well under 2%.
		// So this checks every primitive's own extents.
		//
		// The threshold is 60% retention per axis, which is a collapse detector,
		// not a fidelity bound: a collapsed part retains ~0%, while the measured
		// worst case here is 70.3% (two 1,886-triangle parts) with only three of
		// 201 parts below 90%. Per-axis fidelity is genuinely looser than the
		// scene-level 2% — see the task 3 report.
		const doc = await welded('vermillion');
		const before = trianglePrimitives(doc).map(primitiveExtent);
		await simplifyTo(doc, 90_000);
		const after = trianglePrimitives(doc).map(primitiveExtent);
		expect(after).toHaveLength(before.length);
		for (const [i, source] of before.entries()) {
			for (const axis of [0, 1, 2] as const) {
				// Skip axes a flat part has no extent on to begin with.
				if (source[axis] < 0.001) continue;
				expect(after[i]![axis] / source[axis]).toBeGreaterThan(0.6);
			}
		}
	});

	it('is a no-op when the model is already under target', async () => {
		const doc = await welded('veritech');
		const before = await digest(doc);
		const result = await simplifyTo(doc, 50_000);
		expect(result).toEqual({ before: 19_669, after: 19_669 });
		expect(await digest(doc)).toBe(before);
	});
});

describe('compressGeometry', () => {
	it('shrinks the output with draco and declares the extension', async () => {
		const doc = await welded('meltrandi');
		const plain = (await io.writeBinary(doc)).byteLength;
		await compressGeometry(doc, 'draco');
		expect(
			doc
				.getRoot()
				.listExtensionsUsed()
				.map((e) => e.extensionName)
		).toContain('KHR_draco_mesh_compression');
		expect((await io.writeBinary(doc)).byteLength).toBeLessThan(plain * 0.5);
	});

	it('shrinks the output with meshopt and declares the extension', async () => {
		const doc = await welded('meltrandi');
		const plain = (await io.writeBinary(doc)).byteLength;
		await compressGeometry(doc, 'meshopt');
		expect(
			doc
				.getRoot()
				.listExtensionsUsed()
				.map((e) => e.extensionName)
		).toContain('EXT_meshopt_compression');
		expect((await io.writeBinary(doc)).byteLength).toBeLessThan(plain * 0.5);
	});

	it('leaves the document alone in none mode', async () => {
		const doc = await welded('veritech');
		const before = await digest(doc);
		await compressGeometry(doc, 'none');
		expect(doc.getRoot().listExtensionsUsed()).toHaveLength(0);
		expect(await digest(doc)).toBe(before);
	});

	// The SDF-1 is a 1,210 m object (and #79 may scale it 5x), so the library's
	// 14-bit default would leave a 750 m part on a 4.6 cm grid. A vertex at
	// x = 2e-5 on a unit-wide primitive sits between the 14-bit grid
	// (1/16383 = 6.1e-5) and the 16-bit one (1/65535 = 1.5e-5): only 16 bits
	// land it within half a 16-bit step. Order-independent on purpose, because
	// Draco reorders vertices.
	for (const mode of ['draco', 'meshopt'] as const) {
		it(`quantizes positions to the requested bits with ${mode}`, async () => {
			const fine = 2e-5;
			const nearest = async (bits: number | undefined): Promise<number> => {
				const doc = new Document();
				const buffer = doc.createBuffer();
				const position = doc
					.createAccessor()
					.setType('VEC3')
					.setBuffer(buffer)
					.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, fine, 0, 1, 1, 1, 1, 0, 1, 1]));
				const indices = doc
					.createAccessor()
					.setType('SCALAR')
					.setBuffer(buffer)
					.setArray(new Uint16Array([0, 1, 2, 3, 4, 5]));
				const prim = doc.createPrimitive().setAttribute('POSITION', position).setIndices(indices);
				doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
				await compressGeometry(doc, mode, bits);
				const glb = await io.writeBinary(doc);
				await MeshoptDecoder.ready;
				const reader = (await createIO()).registerDependencies({
					'draco3d.decoder': await draco3d.createDecoderModule(),
					'meshopt.decoder': MeshoptDecoder
				});
				const back = await reader.readBinary(glb);
				let best = Infinity;
				for (const node of back.getRoot().listNodes()) {
					const p = node.getMesh()?.listPrimitives()[0]?.getAttribute('POSITION');
					if (!p) continue;
					// Quantized meshopt output dequantizes through the node transform,
					// so compare world-space x.
					const world = node.getWorldMatrix();
					const element = [0, 0, 0];
					for (let i = 0; i < p.getCount(); i++) {
						p.getElement(i, element);
						best = Math.min(best, Math.abs(element[0]! * world[0] + world[12] - fine));
					}
				}
				return best;
			};
			expect(await nearest(16)).toBeLessThan(0.5 / 65535);
			expect(await nearest(undefined)).toBeGreaterThan(0.5 / 65535);
		});
	}

	it('adds no extension to a document with no geometry', async () => {
		const doc = new Document();
		doc.createScene();
		await compressGeometry(doc, 'draco');
		expect(doc.getRoot().listExtensionsUsed()).toHaveLength(0);
	});
});

describe('determinism', () => {
	// sharp, meshoptimizer and draco3dgltf are all native, and the pipeline's
	// promise is that two runs over the same input agree byte for byte.
	it('produces identical bytes when resize, weld, simplify and draco run twice', async () => {
		const run = async (): Promise<string> => {
			const doc = await io.read(join(REPO_ROOT, 'assets/source/meltrandi/scene.gltf'));
			await resizeTextures(doc, 1024);
			await weldVertices(doc);
			await simplifyTo(doc, 40_000);
			await compressGeometry(doc, 'draco');
			expect(countTriangles(doc)).toBeLessThan(44_000);
			return digest(doc);
		};
		expect(await run()).toBe(await run());
	});
});
