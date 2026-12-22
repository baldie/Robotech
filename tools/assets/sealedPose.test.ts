import { Document, type Node } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import {
	articulateAndFlatten,
	measureDeck,
	partSpans,
	sampleClip,
	tameTexcoords
} from './sealedPose';

/** A one-triangle-quad mesh: a flat square of side 2 in x/z at height y, facing +Y. */
function plate(doc: Document, name: string, y = 0, uv?: number[]): Node {
	const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
	const pos = doc
		.createAccessor()
		.setType('VEC3')
		.setBuffer(buffer)
		.setArray(new Float32Array([-1, y, -1, -1, y, 1, 1, y, 1, 1, y, -1]));
	const idx = doc
		.createAccessor()
		.setType('SCALAR')
		.setBuffer(buffer)
		.setArray(new Uint16Array([0, 1, 2, 0, 2, 3]));
	const prim = doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx);
	if (uv) {
		prim.setAttribute(
			'TEXCOORD_0',
			doc.createAccessor().setType('VEC2').setBuffer(buffer).setArray(new Float32Array(uv))
		);
		prim.setMaterial(
			doc.createMaterial().setBaseColorTexture(doc.createTexture().setMimeType('image/png'))
		);
	}
	return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}

function sceneOf(doc: Document) {
	return doc.getRoot().getDefaultScene() ?? doc.createScene();
}

describe('sealedPose (#281)', () => {
	it('samples a clip linearly at a time, and holds named nodes at another', () => {
		const doc = new Document();
		const a = doc.createNode('a');
		const gun = doc.createNode('gun');
		sceneOf(doc).addChild(a).addChild(gun);
		const buffer = doc.createBuffer();
		const times = doc
			.createAccessor()
			.setBuffer(buffer)
			.setArray(new Float32Array([0, 2]));
		const anim = doc.createAnimation('clip');
		for (const node of [a, gun]) {
			const values = doc
				.createAccessor()
				.setType('VEC3')
				.setBuffer(buffer)
				.setArray(new Float32Array([0, 0, 0, 10, 0, 0]));
			const sampler = doc.createAnimationSampler().setInput(times).setOutput(values);
			anim
				.addSampler(sampler)
				.addChannel(
					doc
						.createAnimationChannel()
						.setTargetNode(node)
						.setTargetPath('translation')
						.setSampler(sampler)
				);
		}
		sampleClip(doc, { clip: 'clip', at: 1.5, hold: [{ node: /^gun$/, at: 0.5 }] });
		expect(a.getTranslation()).toEqual([7.5, 0, 0]);
		expect(gun.getTranslation()).toEqual([2.5, 0, 0]);
		expect(() => sampleClip(doc, { clip: 'none', at: 0 })).toThrow(/no clip/);
	});

	it('swings a joint’s subtree about the joint so a part’s axes point where asked, then flattens', () => {
		const doc = new Document();
		// A part hanging down from a joint at (0, 10, 0): its forward (+X) points down.
		const joint = doc.createNode('joint').setTranslation([0, 10, 0]);
		const part = plate(doc, 'part')
			.setTranslation([0, -5, 0])
			.setRotation([0, 0, -Math.SQRT1_2, Math.SQRT1_2]);
		joint.addChild(part);
		sceneOf(doc).addChild(joint);
		articulateAndFlatten(doc, [
			{
				joint: 'joint',
				part: 'part',
				forward: [1, 0, 0],
				up: [0, 1, 0],
				toForward: [0, 0, 1],
				toUp: [0, 1, 0]
			}
		]);
		const nodes = doc.getRoot().listNodes();
		expect(nodes.map((n) => n.getName())).toEqual(['part']);
		expect(nodes[0]!.getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
		// Swung up about the joint: now 5 m ahead of it at its height, level and facing up.
		const deck = measureDeck(nodes[0]!.getMesh()!.listPrimitives(), 'z');
		expect(deck.tilt).toBeCloseTo(0, 5);
		expect(deck.top).toBeCloseTo(10, 5);
		expect(deck.bow).toBeCloseTo(6, 5);
		expect(deck.middle).toBeCloseTo(0, 5);
		expect(doc.getRoot().listAnimations()).toEqual([]);
	});

	it('measures the deck as the level plane with the most area, and its bow as the foremost point', () => {
		const doc = new Document();
		const deck = plate(doc, 'deck', 3);
		const prims = deck.getMesh()!.listPrimitives();
		const m = measureDeck(prims, '-x');
		expect(m).toMatchObject({ top: 3, bow: -1, middle: 0, length: 2, width: 2 });
		expect(m.tilt).toBeCloseTo(0, 6);
	});

	it('boxes each big enough part, outward to the decimetre, in the loader’s frame, dropping boxes inside others', () => {
		const doc = new Document();
		const big = plate(doc, 'big').setScale([50, 1, 50]);
		const inside = plate(doc, 'inside', 0).setScale([20, 1, 20]);
		const small = plate(doc, 'small', 0).setScale([5, 1, 5]).setTranslation([200, 0, 0]);
		sceneOf(doc).addChild(big).addChild(inside).addChild(small);
		articulateAndFlatten(doc);
		const spans = partSpans(doc, { minSize: 25, root: [-350, 0, 0] });
		// glTF x shows as -x: x -50..50 about the root at -350.
		expect(spans).toEqual([[-400, -300, 0, 0, -50, 50]]);
	});

	it('brings far-flung texture coordinates back by whole repeats, flattening smeared ones', async () => {
		const doc = new Document();
		const quad = plate(doc, 'q', 0, [5000.25, 3.5, 5000.75, 3.5, 5000.75, 4, 5000.25, 4]);
		sceneOf(doc).addChild(quad);
		const smeared = plate(doc, 's', 0, [0.5, 0, 900, 0, 900, 1, 0.5, 1]);
		sceneOf(doc).addChild(smeared);
		expect(await tameTexcoords(doc)).toEqual({ moved: 2, flattened: 2 });
		const uv = (n: Node): number[] =>
			Array.from(
				n.getMesh()!.listPrimitives()[0]!.getAttribute('TEXCOORD_0')!.getArray() as Float32Array
			);
		expect(Math.max(...uv(quad))).toBeLessThan(2);
		expect(Math.min(...uv(quad))).toBeGreaterThanOrEqual(0);
		// The quad's fractions are unchanged: it samples the same texels.
		expect(
			uv(quad)
				.map((v) => v % 1)
				.sort()
		).toEqual([0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 0, 0].sort());
		expect(new Set(uv(smeared)).size).toBeLessThanOrEqual(2);
	});
});
