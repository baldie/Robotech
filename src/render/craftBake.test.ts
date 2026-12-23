import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { createCityCraftCaster } from './city/craftCaster';
import { placeUnder, POSE_SETTLE_FRAMES } from './craftPose';
import { createCraftSnapshot } from './craftSnapshot';
import { createCasterStandIn } from './lighting/standIn';

/** The most the merges may upload in one frame: far under the 12.7 MB the form change's one frame did. */
const MOST_A_FRAME = 2_000_000;

function rig() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	new FreeCamera('camera', new Vector3(0, 0, -20), scene);
	const pivot = new TransformNode('Aircraft alignment', scene);
	const root = new TransformNode('__root__', scene);
	root.parent = pivot;
	const paint = new StandardMaterial('paint', scene);
	paint.backFaceCulling = false;
	const parts: Mesh[] = [];
	for (let i = 0; i < 12; i++) {
		const part = CreateSphere(`part ${i}`, { segments: 40, diameter: 1 + i / 10 }, scene);
		part.material = paint;
		part.parent = root;
		part.position.set(i * 2, i, -i);
		part.rotation.set(i / 5, i / 7, 0);
		parts.push(part);
	}
	// What each frame uploads.
	let bytes = 0;
	const upload = engine.updateDynamicVertexBuffer.bind(engine);
	engine.updateDynamicVertexBuffer = (buffer, data, byteOffset, byteLength) => {
		bytes += byteLength ?? (data as Float32Array).byteLength;
		upload(buffer, data, byteOffset, byteLength);
	};
	const snapshot = createCraftSnapshot(scene, pivot, root, parts);
	for (const mesh of snapshot.meshes) mesh.isReady = () => true;
	const standIn = createCasterStandIn(scene, pivot, parts, () => true);
	const hull = new StandardMaterial('City shadow hull', scene);
	const caster = createCityCraftCaster(scene, pivot, parts, hull, () => true);
	/** Draws a frame; the bytes it uploaded. */
	const frame = () => {
		bytes = 0;
		scene.render();
		caster.meshes();
		return bytes;
	};
	const done = () => snapshot.standing && !!standIn.mesh && caster.meshes().length === 1;
	return { engine, root, parts, snapshot, standIn, frame, done };
}

/** The part's own vertices placed under `root`, against the merged mesh's. */
function expectBaked(merged: Mesh, parts: readonly Mesh[], root: TransformNode) {
	const got = merged.getVerticesData(VertexBuffer.PositionKind)!;
	const place = new Matrix();
	let at = 0;
	for (const part of parts) {
		placeUnder(part, root, place);
		const own = part.getVerticesData(VertexBuffer.PositionKind)!;
		let worst = 0;
		for (let i = 0; i < own.length; i += 3) {
			const v = Vector3.TransformCoordinates(Vector3.FromArray(own, i), place);
			worst = Math.max(worst, Vector3.Distance(v, Vector3.FromArray(got, at + i)));
		}
		expect(worst).toBeLessThan(1e-4);
		at += own.length;
	}
}

describe("the craft's merged copies after its pose changes (#2703)", () => {
	let dispose = () => {};
	afterEach(() => dispose());

	it('spreads their bakes, so no frame uploads them all, and bakes the settled pose', () => {
		const { engine, root, parts, snapshot, standIn, frame, done } = rig();
		dispose = () => engine.dispose();
		const uploads = Array.from({ length: POSE_SETTLE_FRAMES + 20 }, frame);
		expect(done()).toBe(true);
		expect(uploads.slice(0, POSE_SETTLE_FRAMES).every((b) => b === 0)).toBe(true);
		const total = uploads.reduce((a, b) => a + b, 0);
		expect(total).toBeGreaterThan(MOST_A_FRAME);
		expect(Math.max(...uploads)).toBeLessThanOrEqual(MOST_A_FRAME);
		expectBaked(snapshot.meshes[0]!, parts, root);
		expectBaked(standIn.mesh!, parts, root.parent as TransformNode);
	});

	it('starts over when the pose moves part-way through a bake, and settles again first', () => {
		const { engine, root, parts, snapshot, standIn, frame, done } = rig();
		dispose = () => engine.dispose();
		for (let i = 0; i <= POSE_SETTLE_FRAMES; i++) frame();
		expect(done()).toBe(false);
		// The first part, already baked, moves.
		parts[0]!.position.y += 3;
		for (let i = 0; i < POSE_SETTLE_FRAMES; i++) {
			expect(frame()).toBe(0);
			expect(done()).toBe(false);
		}
		for (let i = 0; i < 20; i++) frame();
		expect(done()).toBe(true);
		expectBaked(snapshot.meshes[0]!, parts, root);
		expectBaked(standIn.mesh!, parts, root.parent as TransformNode);
		expect(standIn.mesh!.getBoundingInfo().boundingBox.maximum.x).toBeGreaterThan(20);
	});
});
