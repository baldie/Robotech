import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { craftStandIns } from './casters';
import {
	keepHeadLive,
	letBodyTurn,
	letWingsSweep,
	placeUnder,
	POSE_SETTLE_FRAMES
} from './craftPose';
import { createCraftSnapshot, narrowIndices, type CraftSnapshot } from './craftSnapshot';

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
	const pivot = new TransformNode('Aircraft alignment', scene);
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
	const settle = (n = POSE_SETTLE_FRAMES) => {
		for (let i = 0; i < n; i++) frame();
	};
	return { engine, scene, pivot, root, paint, a, b, lone, frame, settle };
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

	it('leaves a head that follows the aim live, and stands in for the rest while it turns (#2603)', () => {
		const { engine, scene, pivot, root, paint, a, b, lone, frame, settle } = rig();
		dispose = () => engine.dispose();
		const neck = new TransformNode('Transform:Bone.Head_178', scene);
		neck.parent = root;
		const head = CreateBox('head', { size: 1 }, scene);
		head.material = paint;
		head.parent = neck;
		keepHeadLive([a, b, lone, head]);
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b, lone, head]));
		settle(POSE_SETTLE_FRAMES + 1);
		for (let k = 1; k < 4; k++) {
			neck.rotation.y = k * 0.1;
			frame();
			expect(snap.standing).toBe(true);
			expect(head.layerMask).not.toBe(HIDDEN);
		}
	});

	it('keeps a torso and arms that take aim merged while they turn on their pivots (#4077)', () => {
		const { engine, scene, pivot, root, paint, a, b, frame, settle } = rig();
		dispose = () => engine.dispose();
		const torso = new TransformNode('Aim.Torso', scene);
		torso.parent = root;
		const arms = new TransformNode('Aim.Arms', scene);
		arms.parent = torso;
		const box = (name: string, parent: TransformNode) => {
			const m = CreateBox(name, { size: 1 }, scene);
			m.material = paint;
			m.parent = parent;
			m.position.set(1, name.length, 2);
			return m;
		};
		const parts = [
			a,
			b,
			box('ch', torso),
			box('back', torso),
			box('arm', arms),
			box('gun..', arms)
		];
		letBodyTurn(parts, { torso, arms });
		const snap = ready(createCraftSnapshot(scene, pivot, root, parts));
		expect(snap.meshes.map((m) => m.parent)).toEqual(expect.arrayContaining([root, torso, arms]));
		settle(POSE_SETTLE_FRAMES + 1);
		expect(snap.standing).toBe(true);
		for (let k = 1; k < 5; k++) {
			torso.rotation.y = k * 0.1;
			arms.rotation.x = k * 0.07;
			frame();
			expect(snap.standing).toBe(true);
		}
		// Each merge draws where its live parts are.
		const merged = snap.meshes.find((m) => m.parent === arms)!;
		merged.computeWorldMatrix(true);
		const first = Vector3.FromArray(merged.getVerticesData(VertexBuffer.PositionKind)!);
		const own = Vector3.FromArray(parts[4]!.getVerticesData(VertexBuffer.PositionKind)!);
		const at = Vector3.TransformCoordinates(first, merged.getWorldMatrix());
		const live = Vector3.TransformCoordinates(own, parts[4]!.computeWorldMatrix(true));
		expect(Vector3.Distance(at, live)).toBeLessThan(1e-5);
	});

	it('takes sweeping wings in while they hold still, and leaves them live only while they turn (#3021)', () => {
		const { engine, scene, pivot, root, paint, a, b, lone, frame, settle } = rig();
		dispose = () => engine.dispose();
		const hinge = new TransformNode('Transform:Bone.Wing.L.Broid_101', scene);
		hinge.parent = root;
		const missile = CreateBox('Object_200', { size: 1 }, scene);
		missile.position.x = 5;
		const tipPaint = new StandardMaterial('tip', scene);
		missile.material = paint;
		missile.parent = hinge;
		// A material only the two wings have: nothing of it is left to draw while they turn.
		const tips = [1, 2].map((k) => {
			const tip = CreateBox(`tip ${k}`, { size: 1 }, scene);
			tip.material = tipPaint;
			tip.parent = hinge;
			tip.position.x = k * 3;
			return tip;
		});
		const parts = [missile, a, ...tips, b, lone];
		letWingsSweep(parts);
		const snap = ready(createCraftSnapshot(scene, pivot, root, parts));
		const [craft, wingOnly] = snap.meshes as [Mesh, Mesh];
		const all = missile.getTotalIndices() * 3;
		expect(craft.material).toBe(paint);
		settle(POSE_SETTLE_FRAMES + 1);
		const bodyAt = () => [...craft.getVerticesData(VertexBuffer.PositionKind)!.slice(0, 48 * 3)];
		const atRest = bodyAt();
		for (const end of [0.45, 0]) {
			expect([missile, ...tips, a, b].map((m) => m.layerMask)).toEqual(Array(5).fill(HIDDEN));
			expect(craft.subMeshes[0]!.indexCount).toBe(all);
			expect(wingOnly.isEnabled()).toBe(true);
			for (const k of [0.1, 0.2, end]) {
				hinge.rotation.y = k;
				frame();
				// The rest of the craft stays merged; its mesh stops short of the wings.
				expect(snap.standing).toBe(true);
				expect([a.layerMask, b.layerMask]).toEqual([HIDDEN, HIDDEN]);
				expect(craft.subMeshes[0]!.indexCount).toBe((all * 2) / 3);
				expect(wingOnly.isEnabled()).toBe(false);
				for (const m of [missile, ...tips]) expect(m.layerMask).not.toBe(HIDDEN);
			}
			settle(POSE_SETTLE_FRAMES + 1);
			// Its own vertices are baked where the wing now is, the rest untouched.
			expect(bodyAt()).toEqual(atRest);
			const place = new Matrix();
			placeUnder(missile, root, place);
			const own = missile.getVerticesData(VertexBuffer.PositionKind)!;
			const merged = craft.getVerticesData(VertexBuffer.PositionKind)!.slice(48 * 3);
			for (let i = 0; i < own.length; i += 3) {
				const v = Vector3.TransformCoordinates(Vector3.FromArray(own, i), place);
				expect(merged[i]).toBeCloseTo(v.x, 5);
				expect(merged[i + 1]).toBeCloseTo(v.y, 5);
				expect(merged[i + 2]).toBeCloseTo(v.z, 5);
			}
		}
	});

	it('stands in once the pose settles across POSE_SETTLE_FRAMES, and avoids sub-step bake thrashing (#2230)', () => {
		const { engine, scene, pivot, root, a, b, lone, frame, settle } = rig();
		dispose = () => engine.dispose();
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b, lone]));
		frame(); // Initial pose recorded (held = 0).
		expect(snap.standing).toBe(false);

		// Sub-step held frames (1..POSE_SETTLE_FRAMES-1) stay live without baking.
		settle(POSE_SETTLE_FRAMES - 1);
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

		// Moving the alignment pivot (e.g. flight or gait.bob) leaves the pose alone.
		pivot.position.y += 1.25;
		frame();
		expect(snap.standing).toBe(true);

		// A part moving under the pivot sends the parts back live at once, and a 1-3 frame
		// sub-step gap between 60 Hz steps does not prematurely re-bake.
		a.position.y += 0.5;
		frame();
		expect(snap.standing).toBe(false);
		expect(a.layerMask).not.toBe(HIDDEN);
		settle(3);
		expect(snap.standing).toBe(false);
		a.position.y += 0.5;
		frame();
		expect(snap.standing).toBe(false);
		settle(POSE_SETTLE_FRAMES);
		expect(snap.standing).toBe(true);
	});

	it('keeps one bucket for a craft whose legs never walk (#2311)', () => {
		const { engine, scene, pivot, root, paint, a, b } = rig();
		dispose = () => engine.dispose();
		const legPivotL = new TransformNode('LEG.UPPER.L_1', scene);
		const legPivotR = new TransformNode('LEG.UPPER.R_2', scene);
		legPivotL.parent = root;
		legPivotR.parent = root;
		const legL = CreateBox('legL', { size: 1 }, scene);
		const legR = CreateBox('legR', { size: 1 }, scene);
		legL.material = paint;
		legR.material = paint;
		legL.parent = legPivotL;
		legR.parent = legPivotR;
		const snap = createCraftSnapshot(scene, pivot, root, [a, b, legL, legR], undefined, false);
		expect(snap.meshes).toHaveLength(1);
		expect(snap.meshes[0]!.name).not.toContain('(legs)');
	});

	it('keeps upper-body parts merged and standing while leg parts walk (#2230)', () => {
		const { engine, scene, pivot, root, paint, a, b, frame, settle } = rig();
		dispose = () => engine.dispose();
		const legPivotL = new TransformNode('LEG.UPPER.L_1', scene);
		const legPivotR = new TransformNode('LEG.UPPER.R_2', scene);
		legPivotL.parent = root;
		legPivotR.parent = root;
		const legL = CreateBox('legL', { size: 1 }, scene);
		const legR = CreateBox('legR', { size: 1 }, scene);
		legL.material = paint;
		legR.material = paint;
		legL.parent = legPivotL;
		legR.parent = legPivotR;

		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b, legL, legR]));
		expect(snap.meshes).toHaveLength(2);
		frame();
		settle(POSE_SETTLE_FRAMES);
		expect(snap.standing).toBe(true);
		expect([a.layerMask, b.layerMask, legL.layerMask, legR.layerMask]).toEqual([
			HIDDEN,
			HIDDEN,
			HIDDEN,
			HIDDEN
		]);

		// Walking swings legPivotL/R and bobs pivot, leaving upper-body parts [a, b] untouched.
		legPivotL.rotation.x = 0.4;
		legPivotR.rotation.x = -0.4;
		pivot.position.y = 0.15;
		frame();
		// Upper body stays merged & hidden behind its snapshot mesh; legs step aside to draw live.
		expect(snap.standing).toBe(false);
		expect([a.layerMask, b.layerMask]).toEqual([HIDDEN, HIDDEN]);
		expect(legL.layerMask).not.toBe(HIDDEN);
		expect(legR.layerMask).not.toBe(HIDDEN);
		expect(snap.meshes[0]!.isEnabled()).toBe(true);
		expect(snap.meshes[1]!.isEnabled()).toBe(false);

		// Stopping the walk settles the leg bucket back into its snapshot.
		settle(POSE_SETTLE_FRAMES);
		expect(snap.standing).toBe(true);
		expect([legL.layerMask, legR.layerMask]).toEqual([HIDDEN, HIDDEN]);
	});

	it('steps aside while a part is part-faded', () => {
		const { engine, scene, pivot, root, a, b, frame, settle } = rig();
		dispose = () => engine.dispose();
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b]));
		frame();
		settle(POSE_SETTLE_FRAMES);
		expect(snap.standing).toBe(true);
		a.visibility = 0.5;
		frame();
		expect(snap.standing).toBe(false);
		// Whole again: a change of pose, so it settles before standing in.
		a.visibility = 1;
		frame();
		settle(POSE_SETTLE_FRAMES);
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

	it('keeps the shaders of a retired snapshot, and nothing else of it, until it is disposed (#2703)', () => {
		const { engine, scene, pivot, root, a, b, settle } = rig();
		dispose = () => engine.dispose();
		const snap = ready(createCraftSnapshot(scene, pivot, root, [a, b]));
		expect(snap.stood).toBe(false);
		settle(POSE_SETTLE_FRAMES + 1);
		expect(snap.stood).toBe(true);
		const mesh = snap.meshes[0]!;
		snap.retire();
		expect(a.layerMask).not.toBe(HIDDEN);
		expect(craftStandIns(scene).size).toBe(0);
		expect(mesh.geometry).toBeNull();
		expect(scene.meshes).not.toContain(mesh);
		// Babylon keeps a compiled shader on the sub-mesh that drew with it.
		expect(mesh.isDisposed()).toBe(false);
		expect(mesh.subMeshes).toHaveLength(1);
		snap.dispose();
		expect(mesh.isDisposed()).toBe(true);
	});

	it('stores 32-bit indices in 16 bits, the same triangles (#2703)', () => {
		const { engine, a } = rig();
		dispose = () => engine.dispose();
		const wide = Uint32Array.from(a.getIndices()!);
		a.setIndices(wide, a.getTotalVertices());
		narrowIndices([a]);
		expect(a.getIndices()).toBeInstanceOf(Uint16Array);
		expect([...a.getIndices()!]).toEqual([...wide]);
		expect(a.subMeshes).toHaveLength(1);
		expect(a.subMeshes[0]!.indexCount).toBe(wide.length);
	});
});
