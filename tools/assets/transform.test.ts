import { Document, type Node } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { bakeToRestPose } from './stages';
import { sampleTransform, TRANSFORM_PART, writeTransform, type TransformClip } from './transform';

/**
 * A two-bone leg and a fixed body: the hip turns 90 degrees about x between
 * t = 1 and t = 2; a wheel bone under the knee is articulated already, as the
 * gear is on the hero.
 */
function leg() {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const scene = doc.createScene();
	const mesh = () => {
		const position = doc
			.createAccessor()
			.setType('VEC3')
			.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
			.setBuffer(buffer);
		return doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', position));
	};
	const root = doc.createNode('root');
	const body = doc.createNode('body').setMesh(mesh());
	const hip = doc.createNode('hip').setTranslation([0, 0, 2]);
	const thigh = doc.createNode('thigh').setMesh(mesh());
	const knee = doc.createNode('knee').setTranslation([0, -1, 0]);
	const shin = doc.createNode('shin').setMesh(mesh());
	const wheel = doc.createNode('wheel').setTranslation([0, -1, 0]);
	const tyre = doc.createNode('tyre').setMesh(mesh());
	scene.addChild(root);
	root.addChild(body).addChild(hip);
	hip.addChild(thigh).addChild(knee);
	knee.addChild(shin).addChild(wheel);
	wheel.addChild(tyre);
	const s = Math.SQRT1_2;
	const times = doc
		.createAccessor()
		.setType('SCALAR')
		.setArray(new Float32Array([0, 1, 2]));
	const turns = doc
		.createAccessor()
		.setType('VEC4')
		.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, s, 0, 0, s]));
	const sampler = doc.createAnimationSampler().setInput(times).setOutput(turns);
	doc
		.createAnimation('Transform')
		.addSampler(sampler)
		.addChannel(
			doc.createAnimationChannel().setTargetNode(hip).setTargetPath('rotation').setSampler(sampler)
		);
	return { doc, hip, wheel };
}

const spec: TransformClip = {
	clip: 'Transform',
	from: 1,
	to: 2,
	step: 0.5,
	lead: 0.25,
	name: 'Guardian',
	carry: ['Wheel']
};

describe('sampleTransform', () => {
	it('keeps one pivot per rigid moving group: the hip carries the whole leg', () => {
		const { doc } = leg();
		const sampled = sampleTransform(doc, spec, { Wheel: 'wheel' });
		expect(sampled.parts).toEqual({ [TRANSFORM_PART + 'hip']: 'hip' });
		expect([...sampled.deltas.keys()].sort()).toEqual([TRANSFORM_PART + 'hip', 'Wheel']);
	});

	it('starts at the authored pose and leads into the window', () => {
		const { doc } = leg();
		const sampled = sampleTransform(doc, spec, { Wheel: 'wheel' });
		expect(sampled.times).toEqual([0, 0.25, 0.75, 1.25]);
		const first = sampled.deltas.get(TRANSFORM_PART + 'hip')![0]!;
		expect(first).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
	});

	it('leaves every node as authored', () => {
		const { doc, hip } = leg();
		sampleTransform(doc, spec, { Wheel: 'wheel' });
		expect(hip.getRotation()).toEqual([0, 0, 0, 1]);
	});

	it('refuses a carry part that is not articulated', () => {
		const { doc } = leg();
		expect(() => sampleTransform(doc, spec, {})).toThrow(/carry/);
	});
});

describe('writeTransform', () => {
	it('moves each pivot through its world delta after the bake', async () => {
		const { doc } = leg();
		const sampled = sampleTransform(doc, spec, { Wheel: 'wheel' });
		await bakeToRestPose(doc, { Wheel: 'wheel', ...sampled.parts });
		writeTransform(doc, sampled);
		const animation = doc.getRoot().listAnimations()[0]!;
		expect(animation.getName()).toBe('Guardian');
		const channel = (node: string, path: string) =>
			animation
				.listChannels()
				.find((c) => (c.getTargetNode() as Node).getName() === node && c.getTargetPath() === path)!;
		const last = (node: string, path: string, size: number) => {
			const array = channel(node, path).getSampler()!.getOutput()!.getArray()!;
			return Array.from(array.slice(array.length - size) as ArrayLike<number>).map(
				(v) => Math.round(v * 1e4) / 1e4 + 0
			);
		};
		// The hip turns a quarter about x and stays where it is.
		const s = Math.round(Math.SQRT1_2 * 1e4) / 1e4;
		expect(last(TRANSFORM_PART + 'hip', 'rotation', 4)).toEqual([s, 0, 0, s]);
		expect(last(TRANSFORM_PART + 'hip', 'translation', 3)).toEqual([0, 0, 2]);
		// The wheel, 2 m below the hip, swings up to 2 m behind it (-z).
		expect(last('Wheel', 'translation', 3)).toEqual([0, 0, 0]);
		expect(last('Wheel', 'rotation', 4)).toEqual([s, 0, 0, s]);
	});
});
