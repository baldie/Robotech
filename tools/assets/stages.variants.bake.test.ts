import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document } from '@gltf-transform/core';
import type {
	Accessor,
	NodeIO,
	Primitive,
	Skin,
	TypedArray,
	bbox,
	mat4
} from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { createIO } from './run';
import {
	bakeToRestPose,
	compressGeometry,
	countAnimationChannels,
	countPrimitives,
	countTriangles,
	joinByMaterial,
	simplifyTo,
	weldVertices
} from './stages';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let io: NodeIO;
beforeAll(async () => {
	io = await createIO();
	// createIO carries the write-time encoders only. Reading a meshopt-compressed
	// document back needs the decoder, which the round-trip test below relies on.
	io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
});

function source(id: string): Promise<Document> {
	return io.read(join(REPO_ROOT, 'assets/source', id, 'scene.gltf'));
}

/** World-space bounding box of every mesh-bearing node, keyed by node name. */
function meshNodeBounds(doc: Document): Map<string, bbox> {
	const out = new Map<string, bbox>();
	for (const node of doc.getRoot().listNodes()) {
		if (node.getMesh()) out.set(node.getName(), getBounds(node));
	}
	return out;
}

/** The largest distance between two bounding boxes' corners. */
function cornerDrift(a: bbox, b: bbox): number {
	let worst = 0;
	for (const axis of [0, 1, 2] as const) {
		worst = Math.max(worst, Math.abs(a.min[axis] - b.min[axis]));
		worst = Math.max(worst, Math.abs(a.max[axis] - b.max[axis]));
	}
	return worst;
}

/**
 * `a * b`, both column-major 4x4 matrices. Duplicated from stages.ts on purpose:
 * it keeps this placement check independent of the implementation it verifies.
 */
function matrixProduct(a: readonly number[], b: readonly number[]): mat4 {
	const out = new Array<number>(16);
	for (let col = 0; col < 4; col++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[col * 4 + k]!;
			out[col * 4 + row] = sum;
		}
	}
	return out as mat4;
}

/**
 * World-space bounds of a skinned primitive, worked out from scratch by linear
 * blend skinning: joint world matrix times inverse bind matrix, blended by each
 * vertex's weights. Deliberately independent of `bakeToRestPose`, which takes a
 * single-matrix shortcut for a rigid skin — so this is a real check on the
 * placement of a baked skinned part, not a restatement of it.
 */
function skinnedBounds(prim: Primitive, skin: Skin): bbox {
	const position = prim.getAttribute('POSITION')!;
	const jointsAttr = prim.getAttribute('JOINTS_0')!;
	const weightsAttr = prim.getAttribute('WEIGHTS_0')!;
	const inverseBind = skin.getInverseBindMatrices()!;
	const skinMatrices = skin
		.listJoints()
		.map((joint, i) =>
			matrixProduct(joint.getWorldMatrix(), inverseBind.getElement(i, new Array<number>(16)))
		);
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	const vertex = [0, 0, 0];
	const joints = [0, 0, 0, 0];
	const weights = [0, 0, 0, 0];
	for (let i = 0; i < position.getCount(); i++) {
		position.getElement(i, vertex);
		jointsAttr.getElement(i, joints);
		weightsAttr.getElement(i, weights);
		for (const axis of [0, 1, 2] as const) {
			let sum = 0;
			for (let k = 0; k < 4; k++) {
				const m = skinMatrices[joints[k]!]!;
				const row = m[axis]! * vertex[0]! + m[4 + axis]! * vertex[1]! + m[8 + axis]! * vertex[2]!;
				sum += weights[k]! * (row + m[12 + axis]!);
			}
			min[axis] = Math.min(min[axis]!, sum);
			max[axis] = Math.max(max[axis]!, sum);
		}
	}
	return { min: min as [number, number, number], max: max as [number, number, number] };
}

/** A document with one mesh node skinned to `joints`, with the given weights. */
function skinnedDocument(weights: number[]): Document {
	const doc = new Document();
	const scene = doc.createScene();
	const bone = doc.createNode('bone').setTranslation([3, 0, 0]);
	scene.addChild(bone);
	const vec4 = (array: TypedArray): Accessor =>
		doc.createAccessor().setType('VEC4').setArray(array);
	const prim = doc
		.createPrimitive()
		.setAttribute(
			'POSITION',
			doc
				.createAccessor()
				.setType('VEC3')
				.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
		)
		.setAttribute('JOINTS_0', vec4(new Uint16Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0])))
		.setAttribute('WEIGHTS_0', vec4(new Float32Array(weights)))
		.setIndices(doc.createAccessor().setArray(new Uint32Array([0, 1, 2])));
	const skin = doc
		.createSkin()
		.addJoint(bone)
		.addJoint(doc.createNode('bone2'))
		.setInverseBindMatrices(
			doc
				.createAccessor()
				.setType('MAT4')
				.setArray(
					// prettier-ignore
					new Float32Array([
						1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1,
						1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1
					])
				)
		);
	scene.addChild(
		doc.createNode('skinned').setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin)
	);
	return doc;
}

describe('countAnimationChannels', () => {
	it('counts channels across every clip', async () => {
		const doc = await source('vermillion');
		expect(doc.getRoot().listAnimations()).toHaveLength(2);
		expect(countAnimationChannels(doc)).toBe(273);
	});

	it('reports zero for a document with no animation', () => {
		expect(countAnimationChannels(new Document())).toBe(0);
	});
});

describe('bakeToRestPose', () => {
	it('leaves every part where it was', async () => {
		// The plan's standing risk: nearly every part of the hero sits at a local
		// identity and takes its placement from the bone chain above it, so a bake
		// that resolved only local transforms would pile 201 parts on the origin.
		const doc = await source('vermillion');
		const before = meshNodeBounds(doc);
		expect(before.size).toBe(201);
		const scene = doc.getRoot().getDefaultScene()!;
		const sceneBefore = getBounds(scene);
		const skinnedName = doc
			.getRoot()
			.listNodes()
			.find((node) => node.getSkin())!
			.getName();
		await bakeToRestPose(doc);
		const after = meshNodeBounds(doc);
		expect(after.size).toBe(201);
		// The skinned part is excluded here: getBounds ignores skinning, so its
		// "before" box is not where a renderer puts it. Covered on its own below.
		for (const [name, box] of before) {
			if (name === skinnedName) continue;
			const baked = after.get(name);
			expect(baked, name).toBeDefined();
			// Float32 vertex data, so the bake is exact only to single precision.
			expect(cornerDrift(box, baked!), name).toBeLessThan(1e-3);
		}
		expect(cornerDrift(sceneBefore, getBounds(scene))).toBeLessThan(1e-3);
	});

	it('bakes the rigidly skinned part to where the skin put it', async () => {
		const doc = await source('vermillion');
		const skin = doc.getRoot().listSkins()[0]!;
		const skinnedNode = doc
			.getRoot()
			.listNodes()
			.find((n) => n.getSkin())!;
		const prim = skinnedNode.getMesh()!.listPrimitives()[0]!;
		const name = skinnedNode.getName();
		const expected = skinnedBounds(prim, skin);
		await bakeToRestPose(doc);
		const baked = doc
			.getRoot()
			.listNodes()
			.find((n) => n.getName() === name)!;
		expect(baked).toBeDefined();
		expect(cornerDrift(expected, getBounds(baked))).toBeLessThan(1e-3);
	});

	it('hoists every mesh node to the scene root with no transform', async () => {
		const doc = await source('vermillion');
		await bakeToRestPose(doc);
		const scene = doc.getRoot().getDefaultScene()!;
		const nodes = doc.getRoot().listNodes();
		// The 214 bone and grouping nodes are inert once the skin is gone.
		expect(nodes).toHaveLength(201);
		expect(scene.listChildren()).toHaveLength(201);
		for (const node of nodes) {
			expect(node.getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
		}
	});

	it('removes the animation clips, their channels and the skin', async () => {
		const doc = await source('vermillion');
		await bakeToRestPose(doc);
		const root = doc.getRoot();
		expect(root.listAnimations()).toHaveLength(0);
		expect(countAnimationChannels(doc)).toBe(0);
		expect(root.listSkins()).toHaveLength(0);
		const semantics = root
			.listMeshes()
			.flatMap((mesh) => mesh.listPrimitives())
			.flatMap((prim) => prim.listSemantics());
		expect(semantics.filter((s) => s.startsWith('JOINTS_') || s.startsWith('WEIGHTS_'))).toEqual(
			[]
		);
	});

	it('keeps the triangle count', async () => {
		const doc = await source('vermillion');
		await bakeToRestPose(doc);
		expect(countTriangles(doc)).toBe(231_189);
		expect(countPrimitives(doc)).toBe(201);
	});

	it('gives each node its own copy of a shared mesh', async () => {
		// Baking writes into vertex data, so two nodes sharing a mesh would both
		// bake into it and the second would land at the wrong place.
		const doc = new Document();
		const mesh = doc.createMesh().addPrimitive(
			doc.createPrimitive().setAttribute(
				'POSITION',
				doc
					.createAccessor()
					.setType('VEC3')
					.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
			)
		);
		const scene = doc.createScene();
		const left = doc.createNode('left').setMesh(mesh).setTranslation([10, 0, 0]);
		const right = doc.createNode('right').setMesh(mesh).setTranslation([-10, 0, 0]);
		scene.addChild(left).addChild(right);
		await bakeToRestPose(doc);
		expect(getBounds(left).min[0]).toBeCloseTo(10, 5);
		expect(getBounds(right).min[0]).toBeCloseTo(-10, 5);
	});

	it('refuses a blend-skinned primitive rather than misplacing it', async () => {
		const doc = skinnedDocument([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0]);
		await expect(bakeToRestPose(doc)).rejects.toThrow(/blend-skinned/);
	});

	it('bakes a rigid skin whose weights are given as 1', async () => {
		const doc = skinnedDocument([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
		await bakeToRestPose(doc);
		const node = doc.getRoot().listNodes()[0]!;
		expect(node.getSkin()).toBeNull();
		// Joint 0 translates by [3, 0, 0] and its inverse bind matrix is identity.
		expect(getBounds(node).min[0]).toBeCloseTo(3, 5);
	});

	/**
	 * The guard covers joints only. A plain mesh node nested under another mesh
	 * node that was already baked would still mis-bake: clearing the first
	 * node's parent and transform changes the second's world matrix, and nothing
	 * here notices. No model in the source set nests mesh nodes, which is why
	 * the narrower guard is what exists.
	 */
	it('refuses to bake when a mesh node is an ancestor of a joint', async () => {
		const doc = new Document();
		const scene = doc.createScene();
		const mesh = () =>
			doc.createMesh().addPrimitive(
				doc.createPrimitive().setAttribute(
					'POSITION',
					doc
						.createAccessor()
						.setType('VEC3')
						.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
				)
			);
		// Hoisting 'shoulder' would move 'bone' with it, so the skinned part below
		// would bake against a joint tree that has already shifted.
		const bone = doc.createNode('bone').setTranslation([2, 0, 0]);
		const shoulder = doc.createNode('shoulder').setMesh(mesh()).setTranslation([0, 5, 0]);
		shoulder.addChild(bone);
		scene.addChild(shoulder);
		scene.addChild(
			doc.createNode('skinned').setMesh(mesh()).setSkin(doc.createSkin().addJoint(bone))
		);
		await expect(bakeToRestPose(doc)).rejects.toThrow(/'shoulder' is an ancestor of joint 'bone'/);
	});
});

describe('bakeToRestPose with articulated parts (#229)', () => {
	const NOSE = { 'Gear.Nose': 'Bone.gearFRONT_202' };

	it('keeps a named part on a pivot at its bone, every vertex where it was', async () => {
		const doc = await source('vermillion');
		const before = meshNodeBounds(doc);
		const bone = doc
			.getRoot()
			.listNodes()
			.find((n) => n.getName() === 'Bone.gearFRONT_202')!;
		const hinge = bone.getWorldMatrix().slice(12, 15);
		await bakeToRestPose(doc, NOSE);
		const scene = doc.getRoot().getDefaultScene()!;
		const pivot = scene.listChildren().find((n) => n.getName() === 'Gear.Nose')!;
		expect(pivot).toBeDefined();
		expect(pivot.getMesh()).toBeNull();
		// Translation only, so a renderer turns the part about the source's own axes.
		expect(pivot.getRotation()).toEqual([0, 0, 0, 1]);
		expect(pivot.getScale()).toEqual([1, 1, 1]);
		pivot.getTranslation().forEach((v, i) => expect(v).toBeCloseTo(hinge[i]!, 5));
		// The nose leg, its wheel strut, the strut's bar and the wheel: six meshes.
		const parts = pivot.listChildren();
		expect(parts).toHaveLength(6);
		for (const part of parts) {
			expect(part.getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
			expect(
				cornerDrift(before.get(part.getName())!, getBounds(part)),
				part.getName()
			).toBeLessThan(1e-3);
		}
		// Everything else is hoisted as before.
		expect(scene.listChildren()).toHaveLength(201 - 6 + 1);
	});

	it('refuses a part whose node the model does not have', async () => {
		const doc = await source('vermillion');
		await expect(bakeToRestPose(doc, { 'Gear.Nose': 'Bone.nothing' })).rejects.toThrow(
			/no node named 'Bone.nothing'/
		);
	});

	it('survives the join as its own node', async () => {
		const doc = await source('vermillion');
		await bakeToRestPose(doc, NOSE);
		await joinByMaterial(doc);
		const scene = doc.getRoot().getDefaultScene()!;
		const pivot = scene.listChildren().find((n) => n.getName() === 'Gear.Nose')!;
		expect(pivot.listChildren().length).toBeGreaterThan(0);
		expect(countTriangles(doc)).toBe(231_189);
	});
});

describe('joinByMaterial', () => {
	it('keeps the triangle count and the bounding box', async () => {
		const doc = await source('vermillion');
		const scene = doc.getRoot().getDefaultScene()!;
		await bakeToRestPose(doc);
		const before = getBounds(scene);
		await joinByMaterial(doc);
		expect(countTriangles(doc)).toBe(231_189);
		expect(cornerDrift(before, getBounds(scene))).toBeLessThan(1e-3);
	});

	it('merges nothing in a document whose primitives share no material', async () => {
		const doc = await source('veritech');
		const { before, after } = await joinByMaterial(doc);
		expect(before).toBe(2);
		expect(after).toBe(2);
	});
});

describe('slice variant', () => {
	it('reduces the hero from 201 primitives to fewer than 60', async () => {
		const doc = await source('vermillion');
		await bakeToRestPose(doc);
		const { before, after } = await joinByMaterial(doc);
		expect(before).toBe(201);
		expect(after).toBeLessThan(60);
		// Pinned, because an accidental over- or under-merge is worth hearing
		// about: 47 materials, seven of which split across groups whose vertex
		// attribute layouts cannot be merged.
		expect(after).toBe(54);
	});

	it('removes all animations', async () => {
		const doc = await source('vermillion');
		expect(countAnimationChannels(doc)).toBe(273);
		await bakeToRestPose(doc);
		await joinByMaterial(doc);
		expect(countAnimationChannels(doc)).toBe(0);
		expect(doc.getRoot().listAnimations()).toHaveLength(0);
	});
});

describe('rig variant', () => {
	/**
	 * The rig as the pipeline builds it, written and read back. Review Focus 2:
	 * weld, simplify and meshopt all rewrite accessors, and a dropped animation
	 * is invisible until the day the rig is needed — so this asserts on the
	 * bytes that actually ship, not on the in-memory document.
	 */
	async function builtRig(): Promise<Document> {
		const doc = await source('vermillion');
		await weldVertices(doc);
		await simplifyTo(doc, 90_000);
		await compressGeometry(doc, 'meshopt');
		return io.readBinary(await io.writeBinary(doc));
	}

	it('preserves every animation channel', async () => {
		const doc = await builtRig();
		const animations = doc.getRoot().listAnimations();
		expect(animations.map((a) => a.listChannels().length)).toEqual([248, 25]);
		expect(animations.map((a) => a.listSamplers().length)).toEqual([248, 25]);
		expect(countAnimationChannels(doc)).toBe(273);
		// Every channel still points at a node and carries keyframes.
		for (const animation of animations) {
			for (const channel of animation.listChannels()) {
				expect(channel.getTargetNode()).not.toBeNull();
				expect(channel.getSampler()?.getInput()?.getCount()).toBeGreaterThan(0);
			}
		}
	});

	it('preserves both clip names', async () => {
		const doc = await builtRig();
		expect(
			doc
				.getRoot()
				.listAnimations()
				.map((a) => a.getName())
		).toEqual(['__ActionLegGERWALKgunner', 'ActionLegs']);
	});

	it('preserves the skin and its 90 joints', async () => {
		const doc = await builtRig();
		const skins = doc.getRoot().listSkins();
		expect(skins).toHaveLength(1);
		expect(skins[0]!.listJoints()).toHaveLength(90);
		expect(skins[0]!.getInverseBindMatrices()?.getCount()).toBe(90);
		const skinned = doc
			.getRoot()
			.listNodes()
			.filter((node) => node.getSkin());
		expect(skinned).toHaveLength(1);
		const prim = skinned[0]!.getMesh()!.listPrimitives()[0]!;
		expect(prim.getAttribute('JOINTS_0')).not.toBeNull();
		expect(prim.getAttribute('WEIGHTS_0')).not.toBeNull();
	});

	it('keeps every part, unlike the slice', async () => {
		const doc = await builtRig();
		expect(countPrimitives(doc)).toBe(201);
	});
});
