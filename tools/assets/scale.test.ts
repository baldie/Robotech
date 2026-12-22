import { Document } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import { beforeAll, describe, expect, it } from 'vitest';
import { MODELS } from './config';
import { centrePivot, measureLongestAxis, normaliseScale } from './scale';

/** A single box mesh spanning min..max, parented under a node offset from the origin. */
function boxDoc(min: [number, number, number], max: [number, number, number]): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const positions = doc
		.createAccessor()
		.setType('VEC3')
		.setBuffer(buffer)
		.setArray(new Float32Array([...min, ...max]));
	const prim = doc.createPrimitive().setAttribute('POSITION', positions).setMode(0);
	const mesh = doc.createMesh().addPrimitive(prim);
	const node = doc.createNode('box').setMesh(mesh).setTranslation([3, 4, 5]);
	doc.createScene().addChild(node);
	return doc;
}

function worldBounds(doc: Document) {
	return getBounds(doc.getRoot().listScenes()[0]!);
}

describe('normaliseScale', () => {
	it('scales a model so its longest axis equals the given length', async () => {
		const doc = boxDoc([0, 0, 0], [2, 10, 4]);
		await normaliseScale(doc, 50);
		expect(measureLongestAxis(doc)).toBeCloseTo(50, 1);
		const b = worldBounds(doc);
		expect(Math.abs(b.max[1] - b.min[1] - 50)).toBeLessThan(0.05);
	});

	it('reports the factor it applied', async () => {
		const doc = boxDoc([0, 0, 0], [2, 10, 4]);
		expect(await normaliseScale(doc, 50)).toBeCloseTo(5, 6);
	});

	// Against the real Veritech and SDF-1 sources (Git LFS): scale.bake.test.ts (#814).
});

describe('centrePivot', () => {
	let doc: Document;
	beforeAll(async () => {
		doc = boxDoc([-1, 2, 3], [5, 8, 9]);
	});

	it('centre mode puts the bounding box centre at the origin', async () => {
		const d = boxDoc([-1, 2, 3], [5, 8, 9]);
		await centrePivot(d, 'centre');
		const b = worldBounds(d);
		for (const axis of [0, 1, 2] as const) {
			expect((b.min[axis] + b.max[axis]) / 2).toBeCloseTo(0, 5);
		}
	});

	it('base mode centres on the ground plane with the lowest point at y=0', async () => {
		const d = boxDoc([-1, 2, 3], [5, 8, 9]);
		await centrePivot(d, 'base');
		const b = worldBounds(d);
		expect(b.min[1]).toBeCloseTo(0, 5);
		expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(0, 5);
		expect((b.min[2] + b.max[2]) / 2).toBeCloseTo(0, 5);
	});

	it('keeps the size and composes with scaling', async () => {
		await normaliseScale(doc, 100);
		await centrePivot(doc, 'base');
		expect(measureLongestAxis(doc)).toBeCloseTo(100, 3);
		expect(worldBounds(doc).min[1]).toBeCloseTo(0, 4);
	});
});

describe('config', () => {
	it('gives every model a canonical length', () => {
		for (const m of MODELS) expect(m.realWorldLength, m.id).toBeGreaterThan(0);
	});
});
