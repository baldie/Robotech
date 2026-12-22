import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { craftStandIns } from './casters';
import { placeUnder } from './craftPose';
import { createCraftSnapshot, type CraftSnapshot } from './craftSnapshot';

const HIDDEN = 0x10000000;

/** The null engine never compiles a shader: its meshes are taken as ready to draw. */
function ready(snap: CraftSnapshot): CraftSnapshot {
	for (const mesh of snap.meshes) mesh.isReady = () => true;
	return snap;
}

function rig() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	new FreeCamera('camera', new Vector3(0, 0, -20), scene);
	const pivot = new TransformNode('Flight pivot', scene);
	const root = new TransformNode('__root__', scene);
	root.parent = pivot;
	root.scaling.set(1, 1, -1);
	const paint = new StandardMaterial('paint', scene);
	const a = CreateBox('a', { size: 1 }, scene);
	const b = CreateBox('b', { size: 2 }, scene);
	const lone = CreateBox('lone', { size: 1 }, scene);
	for (const m of [a, b]) m.material = paint;
	lone.material = new StandardMaterial('lone', scene);
	a.parent = root;
	b.parent = root;
	lone.parent = root;
	a.position.set(1, 2, 3);
	b.position.set(-4, 0, 1);
	b.rotation.set(0.3, 0.7, 0);
	const frame = () => scene.render();
	return { engine, scene, pivot, root, a, b, lone, frame };
}

describe('createCraftSnapshot', () => {
	let dispose = () => {};
	afterEach(() => dispose());

	it('merges the parts that share a material, and leaves a lone part live', () => {
		const { engine, scene, pivot, root, a, b, lone } = rig();
		dispose = () => engine.dispose();
		const snap = createCraftSnapshot(scene, pivot, root, [a, b, lone]);
		expect(snap.meshes).toHaveLength(1);
		expect(snap.meshes[0]!.material).toBe(a.material);
		expect(snap.meshes[0]!.getTotalVertices()).toBe(a.getTotalVertices() + b.getTotalVertices());
		expect(craftStandIns(scene).has(snap.meshes[0]!)).toBe(true);
		snap.dispose();
		expect(craftStandIns(scene).size).toBe(0);
	});

	it('stands in once the pose holds, baked where the parts are, and steps aside when one moves', () => {
		const { engine, scene, pivot, root, a, b, lone, frame } = rig();
		dispose = () => engine.dispose();
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b, lone]));
		frame();
		expect(snap.standing).toBe(false);
		frame();
		expect(snap.standing).toBe(true);
		expect([a.layerMask, b.layerMask]).toEqual([HIDDEN, HIDDEN]);
		expect(lone.layerMask).not.toBe(HIDDEN);

		// The merged vertices are the parts' own, placed under the glTF root.
		const merged = snap.meshes[0]!.getVerticesData(VertexBuffer.PositionKind)!;
		const own = b.getVerticesData(VertexBuffer.PositionKind)!;
		const place = new Matrix();
		placeUnder(b, root, place);
		const offset = a.getTotalVertices() * 3;
		for (let i = 0; i < own.length; i += 3) {
			const v = Vector3.TransformCoordinates(new Vector3(own[i], own[i + 1], own[i + 2]), place);
			expect(merged[offset + i]).toBeCloseTo(v.x, 5);
			expect(merged[offset + i + 1]).toBeCloseTo(v.y, 5);
			expect(merged[offset + i + 2]).toBeCloseTo(v.z, 5);
		}

		// The pivot flying about leaves the pose alone.
		pivot.position.x += 50;
		frame();
		expect(snap.standing).toBe(true);

		// A part moving under the pivot sends the parts back live at once.
		a.position.y += 0.5;
		frame();
		expect(snap.standing).toBe(false);
		expect(a.layerMask).not.toBe(HIDDEN);
		frame();
		expect(snap.standing).toBe(true);
	});

	it('steps aside while a part is part-faded', () => {
		const { engine, scene, pivot, root, a, b, frame } = rig();
		dispose = () => engine.dispose();
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b]));
		frame();
		frame();
		expect(snap.standing).toBe(true);
		a.visibility = 0.5;
		frame();
		expect(snap.standing).toBe(false);
		// Whole again: a change of pose, so it holds a frame first.
		a.visibility = 1;
		frame();
		frame();
		expect(snap.standing).toBe(true);
	});

	it("copies the parts' winding to the merged mesh", () => {
		const { engine, scene, pivot, root, a, b } = rig();
		dispose = () => engine.dispose();
		a.sideOrientation = 0;
		b.sideOrientation = 0;
		const snap = createCraftSnapshot(scene, pivot, root, [a, b]);
		expect(snap.meshes[0]!.sideOrientation).toBe(0);
	});
});
