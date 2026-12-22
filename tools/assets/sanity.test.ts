import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Document, Logger } from '@gltf-transform/core';
import type { NodeIO, Primitive } from '@gltf-transform/core';
import { EXTTextureWebP, KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ModelConfig, VariantConfig } from './config';
import { createIO } from './run';
import { checkCredit, checkLoadsInBabylon, checkOutput, measureSource } from './sanity';
import type { Finding, SourceMeasurement } from './sanity';
import { compressGeometry, compressTextures } from './stages';

type Vec3 = [number, number, number];
interface Box {
	centre: Vec3;
	size: Vec3;
}

/** The 12 triangles enclosing each box, as one shared vertex buffer. */
function boxVertices(boxes: Box[]): { positions: number[]; normals: number[]; indices: number[] } {
	const positions: number[] = [];
	const normals: number[] = [];
	const indices: number[] = [];
	const faces = [
		[0, 2, 6, 0, 6, 4],
		[1, 5, 7, 1, 7, 3],
		[0, 4, 5, 0, 5, 1],
		[2, 3, 7, 2, 7, 6],
		[0, 1, 3, 0, 3, 2],
		[4, 6, 7, 4, 7, 5]
	];
	for (const box of boxes) {
		const base = positions.length / 3;
		for (let corner = 0; corner < 8; corner++) {
			const sign = [corner & 1 ? 1 : -1, corner & 2 ? 1 : -1, corner & 4 ? 1 : -1];
			for (let axis = 0; axis < 3; axis++) {
				positions.push(box.centre[axis]! + (sign[axis]! * box.size[axis]!) / 2);
				normals.push(sign[axis]! / Math.sqrt(3));
			}
		}
		for (const face of faces) for (const corner of face) indices.push(base + corner);
	}
	return { positions, normals, indices };
}

function boxPrimitive(doc: Document, boxes: Box[], withNormals = true): Primitive {
	const { positions, normals, indices } = boxVertices(boxes);
	const prim = doc
		.createPrimitive()
		.setAttribute(
			'POSITION',
			doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions))
		)
		.setIndices(doc.createAccessor().setArray(new Uint32Array(indices)));
	if (withNormals) {
		prim.setAttribute(
			'NORMAL',
			doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals))
		);
	}
	return prim;
}

/** One scene, one named mesh node per entry. */
function boxDoc(parts: { name: string; boxes: Box[]; normals?: boolean }[]): Document {
	const doc = new Document();
	const scene = doc.createScene();
	for (const part of parts) {
		scene.addChild(
			doc
				.createNode(part.name)
				.setMesh(
					doc
						.createMesh(part.name)
						.addPrimitive(boxPrimitive(doc, part.boxes, part.normals !== false))
				)
		);
	}
	return doc;
}

const variant = (over: Partial<VariantConfig> = {}): VariantConfig => ({
	targetTriangles: null,
	maxTriangles: null,
	pivot: 'centre',
	maxTextureSize: 1024,
	keepMaps: ['baseColor'],
	join: false,
	bakePose: false,
	compress: 'none',
	textureCompress: 'none',
	...over
});

const model = (over: Partial<ModelConfig> = {}): ModelConfig => ({
	id: 'test',
	source: 'assets/source/test/scene.gltf',
	realWorldLength: 10,
	longestAxis: 'x',
	variants: {},
	...over
});

const only = (findings: Finding[], check: string) => findings.filter((f) => f.check === check);

/** A 10 x 4 x 2 box, longest on x, whose scale already matches realWorldLength. */
const SLAB: Box[] = [{ centre: [0, 0, 0], size: [10, 4, 2] }];
function slab(): { doc: Document; source: SourceMeasurement } {
	const doc = boxDoc([{ name: 'hull', boxes: SLAB }]);
	return { doc, source: measureSource(doc) };
}

describe('measureSource', () => {
	it('records the triangle count, world extent and one entry per part', () => {
		const doc = boxDoc([
			{ name: 'left', boxes: [{ centre: [-3, 0, 0], size: [2, 2, 2] }] },
			{ name: 'right', boxes: [{ centre: [3, 0, 0], size: [2, 2, 2] }] }
		]);
		const source = measureSource(doc);
		expect(source.triangles).toBe(24);
		expect(source.extent[0]).toBeCloseTo(8, 5);
		expect(source.extent[1]).toBeCloseTo(2, 5);
		expect(source.occupancy.parts.map((p) => p.name)).toEqual(['left', 'right']);
		for (const part of source.occupancy.parts) expect(part.cells.length).toBeGreaterThan(0);
		expect(source.occupancy.cells.length).toBeGreaterThan(0);
	});

	it('measures the world transform, not local vertex positions', () => {
		// Task 5 puts scale on a wrapper node, so local extents are pre-scale.
		const doc = boxDoc([{ name: 'hull', boxes: SLAB }]);
		const scene = doc.getRoot().listScenes()[0]!;
		const child = scene.listChildren()[0]!;
		scene.removeChild(child);
		scene.addChild(doc.createNode('AssetRoot').setScale([3, 3, 3]).addChild(child));
		expect(measureSource(doc).extent[0]).toBeCloseTo(30, 4);
	});

	it('survives a document with no geometry', () => {
		const source = measureSource(new Document());
		expect(source.triangles).toBe(0);
		expect(source.occupancy.cells).toEqual([]);
	});
});

describe('checkOutput', () => {
	it('reports nothing on an output that matches its source', () => {
		const { doc, source } = slab();
		expect(checkOutput(doc, model(), variant(), source, 1)).toEqual([]);
	});

	it('never throws on a document with no geometry at all', () => {
		const { source } = slab();
		const findings = checkOutput(new Document(), model(), variant(), source, 1);
		expect(findings.some((f) => f.severity === 'fail')).toBe(true);
	});

	describe('bounding box', () => {
		it('fails when the output bounding box differs from source by more than 5%', () => {
			const { source } = slab();
			// The hull has collapsed on y: 4 units become 0.2.
			const out = boxDoc([{ name: 'hull', boxes: [{ centre: [0, 0, 0], size: [10, 0.2, 2] }] }]);
			const findings = only(checkOutput(out, model(), variant(), source, 1), 'bounds');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		it('accepts an output the pipeline deliberately rescaled', () => {
			const { doc, source } = slab();
			const scene = doc.getRoot().listScenes()[0]!;
			const child = scene.listChildren()[0]!;
			scene.removeChild(child);
			scene.addChild(doc.createNode('AssetRoot').setScale([2, 2, 2]).addChild(child));
			const findings = checkOutput(doc, model({ realWorldLength: 20 }), variant(), source, 2);
			expect(only(findings, 'bounds')).toEqual([]);
			expect(only(findings, 'scale')).toEqual([]);
		});
	});

	describe('vertex data', () => {
		it('fails on any non-finite vertex position', () => {
			const { source } = slab();
			const out = boxDoc([{ name: 'hull', boxes: SLAB }]);
			const position = out
				.getRoot()
				.listMeshes()[0]!
				.listPrimitives()[0]!
				.getAttribute('POSITION')!;
			const array = position.getArray() as Float32Array;
			array[4] = Number.NaN;
			const findings = only(checkOutput(out, model(), variant(), source, 1), 'vertex-positions');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		it('warns when a primitive has no triangles left', () => {
			const { source } = slab();
			const out = boxDoc([{ name: 'hull', boxes: SLAB }]);
			out
				.getRoot()
				.listMeshes()[0]!
				.addPrimitive(
					out
						.createPrimitive()
						.setAttribute(
							'POSITION',
							out
								.createAccessor()
								.setType('VEC3')
								.setArray(new Float32Array([0, 0, 0]))
						)
						.setIndices(out.createAccessor().setArray(new Uint32Array([])))
				);
			const findings = only(checkOutput(out, model(), variant(), source, 1), 'empty-primitive');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});

		it('warns when a primitive carries no normals', () => {
			const doc = boxDoc([{ name: 'hull', boxes: SLAB, normals: false }]);
			const findings = only(checkOutput(doc, model(), variant(), measureSource(doc), 1), 'normals');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});
	});

	describe('triangle ceiling', () => {
		it('fails when triangles exceed maxTriangles', () => {
			const { doc, source } = slab();
			const findings = only(
				checkOutput(doc, model(), variant({ maxTriangles: 10 }), source, 1),
				'triangles'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
			expect(findings[0]!.detail).toContain('12');
		});

		it('accepts a count exactly on the ceiling', () => {
			const { doc, source } = slab();
			expect(
				only(checkOutput(doc, model(), variant({ maxTriangles: 12 }), source, 1), 'triangles')
			).toEqual([]);
		});

		it('skips the check when maxTriangles is null', () => {
			const { doc, source } = slab();
			// targetTriangles is a request the simplifier overshoots, never a ceiling.
			const cfg = variant({ targetTriangles: 1, maxTriangles: null });
			expect(only(checkOutput(doc, model(), cfg, source, 1), 'triangles')).toEqual([]);
		});
	});

	describe('textures', () => {
		it('fails when a material references a texture that has no image', () => {
			const { doc, source } = slab();
			doc.createMaterial('paint').setBaseColorTexture(doc.createTexture('base'));
			const findings = only(checkOutput(doc, model(), variant(), source, 1), 'texture-reference');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		it('fails when a texture extension is declared but nothing uses it', () => {
			// A glTF requiring EXT_texture_webp with no images is a trap for loaders.
			const { doc, source } = slab();
			doc.createExtension(EXTTextureWebP).setRequired(true);
			const findings = only(checkOutput(doc, model(), variant(), source, 1), 'texture-extension');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		it('warns when a core slot keepMaps did not ask for survived', () => {
			const { doc, source } = slab();
			doc
				.createMaterial('paint')
				.setNormalTexture(doc.createTexture('n').setImage(new Uint8Array([1, 2, 3])));
			const findings = only(
				checkOutput(doc, model(), variant({ keepMaps: ['baseColor'] }), source, 1),
				'unrequested-texture'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
			expect(findings[0]!.detail).toContain('normalTexture');
		});

		it('warns when an extension texture slot keepMaps did not ask for survived', () => {
			// meltrandi kept a 366 KB specularGlossinessTexture this way.
			const { doc, source } = slab();
			const specGloss = doc.createExtension(KHRMaterialsPBRSpecularGlossiness);
			const material = doc.createMaterial('paint');
			material.setExtension(
				'KHR_materials_pbrSpecularGlossiness',
				specGloss
					.createPBRSpecularGlossiness()
					.setSpecularGlossinessTexture(doc.createTexture('sg').setImage(new Uint8Array([1])))
			);
			const findings = only(
				checkOutput(doc, model(), variant({ keepMaps: ['baseColor'] }), source, 1),
				'unrequested-texture'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.detail).toContain('specularGlossinessTexture');
		});
	});

	describe('scale', () => {
		it('fails when the longest axis does not match realWorldLength', () => {
			const { doc, source } = slab();
			const findings = only(
				checkOutput(doc, model({ realWorldLength: 20 }), variant(), source, 2),
				'scale'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		it('fails when the longest axis is not the axis canon describes', () => {
			const { doc, source } = slab();
			const findings = only(
				checkOutput(doc, model({ longestAxis: 'y' }), variant(), source, 1),
				'longest-axis'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
			expect(findings[0]!.detail).toContain('y');
		});

		it('warns when the scale factor says the source was in the wrong units', () => {
			const { doc, source } = slab();
			const findings = only(checkOutput(doc, model(), variant(), source, 1000), 'units');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});

		it('leaves the sdf1-sized factor alone', () => {
			const { doc, source } = slab();
			expect(only(checkOutput(doc, model(), variant(), source, 605), 'units')).toEqual([]);
		});
	});

	describe('skinning', () => {
		/**
		 * Two 2-unit boxes in one primitive, spanning 6 units on x. The left box
		 * is bound to a joint at the origin and the right one to a joint `offset`
		 * further along x, so the skinned extent is 6 + offset while the vertex
		 * data `getBounds` reads still says 6.
		 */
		const SKINNED_UNSKINNED_LENGTH = 6;
		function skinnedDoc(offset: number): Document {
			const doc = new Document();
			const scene = doc.createScene();
			const anchor = doc.createNode('anchor');
			const mover = doc.createNode('mover').setTranslation([offset, 0, 0]);
			scene.addChild(anchor).addChild(mover);
			const prim = boxPrimitive(doc, [
				{ centre: [-2, 0, 0], size: [2, 2, 2] },
				{ centre: [2, 0, 0], size: [2, 2, 2] }
			]);
			const count = prim.getAttribute('POSITION')!.getCount();
			const joints = new Uint16Array(count * 4);
			const weights = new Float32Array(count * 4);
			for (let i = 0; i < count; i++) {
				// The first box's eight corners follow the anchor, the second's the mover.
				joints[i * 4] = i < 8 ? 0 : 1;
				weights[i * 4] = 1;
			}
			prim
				.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(joints))
				.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(weights));
			const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
			const skin = doc
				.createSkin()
				.addJoint(anchor)
				.addJoint(mover)
				.setInverseBindMatrices(
					doc
						.createAccessor()
						.setType('MAT4')
						.setArray(new Float32Array([...identity, ...identity]))
				);
			scene.addChild(
				doc.createNode('skinned').setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin)
			);
			return doc;
		}

		const skinnedModel = model({ realWorldLength: SKINNED_UNSKINNED_LENGTH });

		it('fails when the skinned extent does not match realWorldLength', () => {
			// getBounds ignores skinning, so normaliseScale fits the wrong extent:
			// the rig ships at a size nothing in the pipeline ever measured.
			const doc = skinnedDoc(8);
			const findings = only(
				checkOutput(doc, skinnedModel, variant(), measureSource(doc), 1),
				'skinned-scale'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
			expect(findings[0]!.detail).toContain('14.000');
		});

		it('accepts a skin whose skinned extent is the size it claims', () => {
			const doc = skinnedDoc(0);
			expect(
				only(checkOutput(doc, skinnedModel, variant(), measureSource(doc), 1), 'skinned-scale')
			).toEqual([]);
		});

		it('warns rather than passing silently when a primitive blends over four joints', () => {
			// skinnedExtent reads JOINTS_0 only, and falls back to the node transform
			// for anything with a second influence set. Documented is not the same as
			// reported.
			const doc = skinnedDoc(0);
			const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
			const count = prim.getAttribute('POSITION')!.getCount();
			prim.setAttribute(
				'JOINTS_1',
				doc
					.createAccessor()
					.setType('VEC4')
					.setArray(new Uint16Array(count * 4))
			);
			const findings = only(
				checkOutput(doc, skinnedModel, variant(), measureSource(doc), 1),
				'skin-influences'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});

		it('warns when a skin needs more joints than WebGL2 guarantees uniforms for', () => {
			// The hero's 90 bones need ~360 vertex uniform vectors; WebGL2 only
			// guarantees 256, so on a minimum-spec device the mech never renders.
			const doc = skinnedDoc(0);
			const skin = doc.getRoot().listSkins()[0]!;
			for (let i = 0; i < 69; i++) skin.addJoint(doc.createNode(`extra${i}`));
			const findings = only(
				checkOutput(doc, skinnedModel, variant(), measureSource(doc), 1),
				'skin-joints'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
			expect(findings[0]!.detail).toContain('71');
		});
	});

	describe('occupancy', () => {
		/** Eight 2-unit boxes on the corners of a 7-unit cube, one part each. */
		const CLUSTER = [-2.5, 2.5].flatMap((x) =>
			[-2.5, 2.5].flatMap((y) =>
				[-2.5, 2.5].map((z) => ({
					name: `b${x}${y}${z}`,
					boxes: [{ centre: [x, y, z] as Vec3, size: [2, 2, 2] as Vec3 }]
				}))
			)
		);
		/**
		 * Dropping a part by index, because the eight boxes do not cover equal
		 * cell counts — they sit differently against the grid, from 98 cells to
		 * 158 of the 1,012 total.
		 */
		const cluster = (drop: number[]) => boxDoc(CLUSTER.filter((_, i) => !drop.includes(i)));
		const clusterModel = model({ realWorldLength: 7 });

		it('says nothing about occupancy once the bounding box has already failed', () => {
			// Both grids are anchored to their own document's bounds, so losing
			// geometry at an extremity misaligns them and the retention figure stops
			// meaning anything. A bounds failure is the honest signal; an occupancy
			// number beside it would only mislead.
			const source = measureSource(slabs(10, 0));
			const collapsed = boxDoc([
				{ name: 'floor', boxes: [{ centre: [0, -1, 0], size: [4, 0.5, 4] }] }
			]);
			const findings = checkOutput(collapsed, slabModel, variant(), source, 1);
			expect(only(findings, 'bounds').map((f) => f.severity)).toEqual(['fail']);
			expect(only(findings, 'occupancy')).toEqual([]);
			expect(only(findings, 'region-occupancy')).toEqual([]);
		});

		it('warns rather than passing silently when the source filled no cells', () => {
			// A fully skinned source snapshots nothing, because getWorldMatrix cannot
			// place a skinned primitive. Failing open without a signal is how a check
			// quietly stops existing.
			const doc = boxDoc([{ name: 'hull', boxes: SLAB }]);
			const empty = measureSource(new Document());
			const findings = only(checkOutput(doc, model(), variant(), empty, 1), 'occupancy');
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});

		it('reports nothing when every part is still there', () => {
			const doc = cluster([]);
			const findings = checkOutput(doc, clusterModel, variant(), measureSource(doc), 1);
			expect(only(findings, 'occupancy')).toEqual([]);
			expect(only(findings, 'region-occupancy')).toEqual([]);
		});

		it('warns when a little of the source volume is no longer covered', () => {
			// One of the eight boxes gone: 90.3% of the source cells still covered.
			const source = measureSource(cluster([]));
			const findings = only(
				checkOutput(cluster([0]), clusterModel, variant(), source, 1),
				'occupancy'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
		});

		it('fails when much of the source volume is no longer covered', () => {
			// Three of the eight boxes gone: 67.4% of the source cells still covered.
			// Which three matters — the five that remain still reach every extreme,
			// so the bounding box is untouched and the occupancy check still runs.
			const source = measureSource(cluster([]));
			const findings = only(
				checkOutput(cluster([0, 1, 2]), clusterModel, variant(), source, 1),
				'occupancy'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
		});

		/**
		 * Two stacked slabs. The whole point of the per-part check: after
		 * joinByMaterial the output has no primitive identity left, so the source
		 * snapshot is what names the part that went missing.
		 */
		const slabs = (roofWidth: number, roofCentre: number) =>
			boxDoc([
				{ name: 'floor', boxes: [{ centre: [0, -1, 0], size: [10, 0.5, 10] }] },
				{ name: 'roof', boxes: [{ centre: [roofCentre, 1, 0], size: [roofWidth, 0.5, 10] }] }
			]);
		const slabModel = model({ realWorldLength: 10 });

		it('warns about a region a part no longer covers', () => {
			const source = measureSource(slabs(10, 0));
			const findings = only(
				checkOutput(slabs(7, -1.5), slabModel, variant(), source, 1),
				'region-occupancy'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('warn');
			expect(findings[0]!.detail).toContain('roof');
		});

		it('fails on a region a part has all but vacated', () => {
			const source = measureSource(slabs(10, 0));
			const findings = only(
				checkOutput(slabs(2, -4), slabModel, variant(), source, 1),
				'region-occupancy'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.severity).toBe('fail');
			expect(findings[0]!.detail).toContain('roof');
		});

		/**
		 * The known blindness, asserted so nobody mistakes a green run for
		 * per-part assurance. Three panels sandwiched together across the same
		 * footprint, less than a cell apart in y: delete the middle one and the
		 * check says nothing, because its neighbours still cover every cell it
		 * filled. This is why per-part collapse detection is cut — see
		 * CutList.md. If someone later makes the check more sensitive, this test
		 * fails and tells them the limitation has moved.
		 */
		const sandwich = (panels: number[]) =>
			boxDoc(
				panels.map((y) => ({
					name: `panel${y}`,
					boxes: [{ centre: [0, y, 0] as Vec3, size: [10, 0.2, 10] as Vec3 }]
				}))
			);

		it('does not detect a panel lost between two others that occupy its cells', () => {
			const source = measureSource(sandwich([-0.3, 0, 0.3]));
			const findings = checkOutput(
				sandwich([-0.3, 0.3]),
				model({ realWorldLength: 10 }),
				variant(),
				source,
				1
			);
			expect(only(findings, 'occupancy')).toEqual([]);
			expect(only(findings, 'region-occupancy')).toEqual([]);
		});

		it('still names the part when the output has joined its primitives away', () => {
			const source = measureSource(slabs(10, 0));
			// One unnamed node with one primitive: the floor, plus a single post at
			// the roof's height. That is what a join followed by a collapse of the
			// roof leaves behind — no primitive identity to measure, and a bounding
			// box the post keeps intact so the occupancy check still runs. The
			// source snapshot is the only thing left that can name the roof.
			const joined = boxDoc([
				{
					name: 'joined',
					boxes: [
						{ centre: [0, -1, 0], size: [10, 0.5, 10] },
						{ centre: [-4.75, 1, -4.75], size: [0.5, 0.5, 0.5] }
					]
				}
			]);
			const findings = only(
				checkOutput(joined, slabModel, variant(), source, 1),
				'region-occupancy'
			);
			expect(findings).toHaveLength(1);
			expect(findings[0]!.detail).toContain('roof');
		});
	});
});

describe('checkCredit', () => {
	const made: string[] = [];
	afterAll(async () => {
		await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
	});
	const scratch = async () => {
		const dir = await mkdtemp(join(tmpdir(), 'sanity-'));
		made.push(dir);
		return dir;
	};

	const CREDIT = 'CC-BY-4.0, by somebody';

	/** An output directory and the source directory it was copied from. */
	async function pair(shipped: string | null, original = CREDIT) {
		const out = await scratch();
		const src = await scratch();
		await writeFile(join(src, 'license.txt'), original);
		if (shipped === null) await writeFile(join(out, 'scene.gltf'), '{}');
		else await writeFile(join(out, 'license.txt'), shipped);
		return { out, src };
	}

	it('fails when the CC-BY credit is missing from the output directory', async () => {
		const { out, src } = await pair(null);
		const findings = await checkCredit(out, src);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('credit');
	});

	it('passes when license.txt sits beside the output, byte for byte', async () => {
		const { out, src } = await pair(CREDIT);
		expect(await checkCredit(out, src)).toEqual([]);
	});

	it('fails when license.txt is empty, which credits nobody', async () => {
		const { out, src } = await pair('    ');
		const findings = await checkCredit(out, src);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
	});

	it('fails when the shipped credit is not the source credit verbatim', async () => {
		// CC-BY-4.0 asks for the credit as given, not a paraphrase of it.
		const { out, src } = await pair('CC-BY-4.0, by somebody else');
		const findings = await checkCredit(out, src);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.detail).toContain('verbatim');
	});

	it('fails when the source has no credit to check the shipped one against', async () => {
		const out = await scratch();
		const src = await scratch();
		await writeFile(join(out, 'license.txt'), CREDIT);
		const findings = await checkCredit(out, src);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
	});
});

describe('checkLoadsInBabylon', () => {
	const made: string[] = [];
	afterAll(async () => {
		await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
	});

	let io: NodeIO;
	beforeAll(async () => {
		io = await createIO();
	});

	/**
	 * The slab, compressed the way the pipeline compresses it and written as
	 * glTF + .bin through the pipeline's own writer. Nothing here is hand-rolled
	 * glTF: a fixture that Babylon rejects because it was built wrong would prove
	 * nothing about the decoders.
	 */
	async function processed(
		compress: 'draco' | 'meshopt' | 'none',
		doc = boxDoc([{ name: 'hull', boxes: SLAB }])
	): Promise<string> {
		const dir = await mkdtemp(join(tmpdir(), 'babylon-'));
		made.push(dir);
		doc.setLogger(new Logger(Logger.Verbosity.ERROR));
		// `boxDoc` builds accessors with no buffer behind them, which is fine for
		// the in-memory checks above but not something glTF can be written from.
		const accessors = doc.getRoot().listAccessors();
		if (accessors.length > 0) {
			const buffer = doc.createBuffer();
			for (const accessor of accessors) accessor.setBuffer(buffer);
		}
		await compressGeometry(doc, compress);
		const file = join(dir, 'scene.gltf');
		await io.write(file, doc);
		return file;
	}

	/**
	 * The slab with a baseColor map on it, through the pipeline's own texture
	 * stage, so the image lands beside the glTF as `base.webp` exactly the way a
	 * real output's textures do.
	 */
	async function processedWithTexture(): Promise<string> {
		const doc = boxDoc([{ name: 'hull', boxes: SLAB }]);
		const png = await sharp({
			create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 40, b: 40 } }
		})
			.png()
			.toBuffer();
		const texture = doc
			.createTexture('base')
			.setImage(new Uint8Array(png))
			.setMimeType('image/png')
			.setURI('base.png');
		const primitive = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
		// A baseColor map with no UVs behind it makes Babylon warn, which is noise
		// in a test that is about something else.
		const uvs = new Float32Array(primitive.getAttribute('POSITION')!.getCount() * 2);
		primitive
			.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvs))
			.setMaterial(doc.createMaterial('hull').setBaseColorTexture(texture));
		await compressTextures(doc, 'webp');
		return processed('none', doc);
	}

	it('fails on a Draco-compressed file when the decoder is unavailable', async () => {
		// `[]` is an environment with no decoder reachable at all: the check must
		// report that rather than reach for Babylon's CDN default.
		const findings = await checkLoadsInBabylon(await processed('draco'), []);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('babylon-load');
		expect(findings[0]!.detail).toContain('KHR_draco_mesh_compression');
	});

	it('passes on a well-formed processed asset', async () => {
		// The same bytes as the test above, with the local decoder available.
		expect(await checkLoadsInBabylon(await processed('draco'))).toEqual([]);
	});

	it('passes on a meshopt-compressed file, decoded from node_modules', async () => {
		expect(await checkLoadsInBabylon(await processed('meshopt'))).toEqual([]);
	});

	it('fails on a meshopt-compressed file when the decoder is unavailable', async () => {
		const findings = await checkLoadsInBabylon(await processed('meshopt'), []);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('babylon-load');
		expect(findings[0]!.detail).toContain('no local script is registered');
	});

	it('reports a file the runtime cannot read as a finding rather than throwing', async () => {
		const file = await processed('none');
		await rm(join(dirname(file), 'scene.bin'));
		const findings = await checkLoadsInBabylon(file);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('babylon-load');
		expect(findings[0]!.detail).toContain('scene.bin');
	});

	it('fails when the runtime loads the file but finds no geometry in it', async () => {
		const empty = new Document();
		empty.createScene();
		const findings = await checkLoadsInBabylon(await processed('none', empty));
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('babylon-load');
		expect(findings[0]!.detail).toContain('0 vertices');
	});

	it('fails when an image the glTF references is not beside it', async () => {
		const file = await processedWithTexture();
		// Present first, so the assertion below cannot be passing because the
		// fixture was unloadable all along.
		expect(await checkLoadsInBabylon(file)).toEqual([]);
		await rm(join(dirname(file), 'base.webp'));
		const findings = await checkLoadsInBabylon(file);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.check).toBe('babylon-load');
		expect(findings[0]!.detail).toContain('base.webp');
	});

	/**
	 * The companion to the test above, and the one that matters more: it pins the
	 * check's blindness rather than its reach. Babylon fetches every referenced
	 * image — which is why a *missing* one fails — but on a `NullEngine` there is
	 * nothing to decode the bytes with, so bytes that are not an image at all
	 * pass. See `CutList.md` (2026-12-05) and the note on `checkLoadsInBabylon`.
	 *
	 * Asserted rather than left as a claim in a comment: if a Babylon version
	 * starts decoding, this test fails and tells whoever is reading that the
	 * cut-list row has expired and a green verdict now means more than it used to.
	 */
	it('does not decode the images it reads, so a corrupt texture is invisible to it', async () => {
		const file = await processedWithTexture();
		await writeFile(join(dirname(file), 'base.webp'), 'these bytes are not a webp image');
		expect(await checkLoadsInBabylon(file)).toEqual([]);
	});

	/**
	 * The third measurement `CutList.md`'s row states, which until now was the
	 * one with nothing behind it: the row claimed "both edges are asserted by
	 * tests" while naming three results, and truncation was only ever measured
	 * by hand. It is also the most realistic of the three - a half-written file
	 * keeps a valid WebP header, so any check that sniffs the magic bytes rather
	 * than decoding would pass it too.
	 */
	it('does not notice an image truncated to half its length either', async () => {
		const file = await processedWithTexture();
		const image = join(dirname(file), 'base.webp');
		const whole = await readFile(image);
		expect(whole.length).toBeGreaterThan(1);
		await writeFile(image, whole.subarray(0, Math.floor(whole.length / 2)));
		expect(await checkLoadsInBabylon(file)).toEqual([]);
	});
});
