import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { setCraftMeshes, shadowOnly } from '../casters';
import { keepHeadLive, letWingsSweep, POSE_SETTLE_FRAMES } from '../craftPose';
import { auditShadows } from '../shadowPolicy';
import { createCityCraftCaster, type CityCraftCaster } from './craftCaster';
import { inSquareOf } from './foeCasters';
import { CITY_LOOK } from './looks';
import { cascadeCenter, cascadesFor, lightMatrix } from './shadowMath';

function advanceFrame(scene: Scene): void {
	(scene as unknown as { _frameId: number })._frameId = scene.getFrameId() + 1;
}

function settle(scene: Scene, caster: CityCraftCaster, frames = POSE_SETTLE_FRAMES) {
	for (let i = 0; i < frames; i++) {
		advanceFrame(scene);
		caster.meshes();
	}
}

describe('createCityCraftCaster (#2207, #2230)', () => {
	it('casts each sweeping wing as one piece that turns on its hinge, never baked again (#3021)', () => {
		const scene = new Scene(new NullEngine());
		const paint = new StandardMaterial('City shadow hull', scene);
		const pivot = new TransformNode('Aircraft alignment', scene);
		const box = (name: string, x: number, parent: TransformNode) => {
			const m = CreateBox(name, { size: 1 }, scene);
			m.position.x = x;
			m.parent = parent;
			m.material = paint;
			return m;
		};
		const wing = (side: 'L' | 'R', x: number) => {
			const hinge = new TransformNode(`Transform:Bone.Wing.${side}.Broid_1`, scene);
			hinge.parent = pivot;
			hinge.position.x = x;
			return { hinge, parts: [box('wing', x, hinge), box('missile', x * 2, hinge)] };
		};
		const wings = [wing('L', -2), wing('R', 2)];
		const body = [box('hull', 0, pivot), box('nose', 1, pivot)];
		const parts = [...body, ...wings.flatMap((w) => w.parts)];
		letWingsSweep(parts);
		let bakes = 0;
		const caster = createCityCraftCaster(
			scene,
			pivot,
			parts,
			paint,
			() => true,
			() => bakes++
		);
		settle(scene, caster, POSE_SETTLE_FRAMES + 1);
		const drawn = caster.meshes();
		expect(drawn).toHaveLength(3);
		expect(drawn.slice(1).map((m) => m.parent)).toEqual(wings.map((w) => w.hinge));
		expect(bakes).toBe(3);
		for (const turn of [0.1, 0.2, 0.3]) {
			for (const { hinge } of wings) hinge.rotation.y = turn;
			advanceFrame(scene);
			expect(caster.meshes()).toEqual(drawn);
		}
		expect(bakes).toBe(3);
		caster.dispose();
	});

	it('merges settled craft parts without sub-step thrashing and falls back live while a part moves', () => {
		const scene = new Scene(new NullEngine());
		const hullMat = new StandardMaterial('City shadow hull', scene);
		const pivot = new TransformNode('Aircraft alignment', scene);
		const root = new TransformNode('__root__', scene);
		root.parent = pivot;
		const wingL = CreateBox('wingL', { size: 2 }, scene);
		wingL.parent = root;
		wingL.position.set(-4, 1, 0);
		wingL.material = new StandardMaterial('wing mat', scene);
		const wingR = CreateBox('wingR', { size: 2 }, scene);
		wingR.parent = root;
		wingR.position.set(4, 1, 0);
		wingR.material = new StandardMaterial('wing mat 2', scene);
		const parts = [wingL, wingR];
		setCraftMeshes(scene, parts, pivot);

		let bakes = 0;
		let shaderReady = false;
		const caster = createCityCraftCaster(
			scene,
			pivot,
			parts,
			hullMat,
			() => shaderReady,
			() => {
				bakes++;
			}
		);

		// Frame 0: initial pose recorded, draws live parts so no frame lacks a shadow.
		expect(caster.meshes()).toEqual(parts);
		expect(bakes).toBe(0);

		// Sub-step held frames (< POSE_SETTLE_FRAMES) do not bake yet.
		settle(scene, caster, POSE_SETTLE_FRAMES - 1);
		expect(caster.meshes()).toEqual(parts);
		expect(bakes).toBe(0);

		// Frame POSE_SETTLE_FRAMES: pose settled -> bakes once, waits until shader is ready.
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);
		expect(bakes).toBe(1);

		// Next frame with shader ready -> 1 merged stand-in mesh with both parts' triangles.
		shaderReady = true;
		advanceFrame(scene);
		const merged = caster.meshes();
		expect(merged).toHaveLength(1);
		const standIn = merged[0]!;
		expect(standIn.name).toBe('City shadow craft stand-in');
		expect(standIn.getTotalIndices() / 3).toBe(
			wingL.getTotalIndices() / 3 + wingR.getTotalIndices() / 3
		);
		expect(shadowOnly(scene).has(standIn)).toBe(true);
		// Passes the #1650 shadow audit (hidden from cameras + shadowOnly).
		expect(auditShadows(scene)).toEqual([]);

		// Moving the alignment pivot alone (flight or gait.bob) keeps the stand-in without re-baking.
		pivot.position.set(50, 20, -30);
		advanceFrame(scene);
		expect(caster.meshes()).toEqual([standIn]);
		expect(bakes).toBe(1);

		// Moving a part under the pivot (transformation / gear) falls back to live parts immediately,
		// and sub-step gaps between 60 Hz ticks do not trigger premature bakes.
		wingR.position.set(5, 1.5, 0);
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);
		settle(scene, caster, 3);
		expect(bakes).toBe(1);
		wingR.position.set(6, 2, 0);
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);

		// Once the pose truly settles across POSE_SETTLE_FRAMES, it re-bakes once and stands in.
		settle(scene, caster, POSE_SETTLE_FRAMES);
		expect(caster.meshes()).toEqual([standIn]);
		expect(bakes).toBe(2);
		const pos = standIn.getVerticesData(VertexBuffer.PositionKind)!;
		let maxX = -Infinity;
		for (let i = 0; i < pos.length; i += 3) maxX = Math.max(maxX, pos[i]!);
		expect(maxX).toBeCloseTo(7, 5);

		// Hiding one part collapses its vertices onto the remaining part so bounds stay tight.
		wingR.isVisible = false;
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);
		settle(scene, caster, POSE_SETTLE_FRAMES);
		expect(caster.meshes()).toEqual([standIn]);
		standIn.computeWorldMatrix(true);
		const localMaxX = standIn.getBoundingInfo().boundingBox.maximum.x;
		expect(localMaxX).toBeCloseTo(-3, 5);

		// Disposing cleans up shadowOnly and leaves the shared hull material intact.
		caster.dispose();
		expect(shadowOnly(scene).has(standIn)).toBe(false);
		expect(standIn.isDisposed()).toBe(true);
		expect(scene.materials).toContain(hullMat);
	});

	it('keeps the upper-body caster merged in 1 draw while leg parts walk (#2230)', () => {
		const scene = new Scene(new NullEngine());
		const hullMat = new StandardMaterial('City shadow hull', scene);
		const pivot = new TransformNode('Aircraft alignment', scene);
		const bodyA = CreateBox('hullA', { size: 3 }, scene);
		const bodyB = CreateBox('hullB', { size: 3 }, scene);
		bodyA.parent = pivot;
		bodyB.parent = pivot;
		const legNodeL = new TransformNode('LEG.LOWER.L_1', scene);
		const legNodeR = new TransformNode('LEG.LOWER.R_2', scene);
		legNodeL.parent = pivot;
		legNodeR.parent = pivot;
		const legL = CreateBox('legL', { size: 2 }, scene);
		const legR = CreateBox('legR', { size: 2 }, scene);
		legL.parent = legNodeL;
		legR.parent = legNodeR;

		let bakes = 0;
		const caster = createCityCraftCaster(
			scene,
			pivot,
			[bodyA, bodyB, legL, legR],
			hullMat,
			() => true,
			() => {
				bakes++;
			}
		);
		caster.meshes();
		settle(scene, caster, POSE_SETTLE_FRAMES);
		const settled = caster.meshes();
		expect(settled).toHaveLength(2);
		expect(bakes).toBe(2); // 1 body bake + 1 leg bake

		// Swing legs as Guardian/Battloid walking does: body stays 1 merged stand-in, legs draw live, 0 bakes.
		for (let step = 1; step <= 4; step++) {
			legNodeL.rotation.x = step * 0.1;
			legNodeR.rotation.x = -step * 0.1;
			pivot.position.y = step * 0.05;
			advanceFrame(scene);
			expect(caster.meshes()).toEqual([settled[0]!, legL, legR]);
			// Two sub-step render frames between 60 Hz steps: still 0 extra bakes.
			settle(scene, caster, 2);
		}
		expect(bakes).toBe(2);

		// Stop walking: only the leg bucket re-bakes once settled.
		settle(scene, caster, POSE_SETTLE_FRAMES);
		expect(caster.meshes()).toHaveLength(2);
		expect(bakes).toBe(3);
		caster.dispose();
	});

	it('casts a head that follows the aim by its own part, the rest still one stand-in (#2603)', () => {
		const scene = new Scene(new NullEngine());
		const pivot = new TransformNode('Flight pivot', scene);
		const [body, tail, head] = ['body', 'tail', 'head'].map((n) => CreateBox(n, {}, scene));
		const neck = new TransformNode('Transform:Bone.Head_178', scene);
		for (const n of [body!, tail!, neck]) n.parent = pivot;
		head!.parent = neck;
		const all = [body!, tail!, head!];
		keepHeadLive(all);
		const hull = new StandardMaterial('City shadow hull', scene);
		const caster = createCityCraftCaster(scene, pivot, all, hull, () => true);
		caster.meshes();
		settle(scene, caster);
		neck.rotation.y = 0.4;
		advanceFrame(scene);
		const now = caster.meshes();
		expect(now).toHaveLength(2);
		expect(now).toContain(head);
		expect(now).not.toContain(body);
		caster.dispose();
	});

	it('culls a parked Veritech stand-in from the tight 70 m pilot square while keeping it in the 380 m wide square', () => {
		const scene = new Scene(new NullEngine());
		const hullMat = new StandardMaterial('City shadow hull', scene);
		const pivot = new TransformNode('Flight pivot', scene);
		const body = CreateBox('body', { size: 4 }, scene);
		const tail = CreateBox('tail', { size: 2 }, scene);
		body.parent = pivot;
		tail.parent = pivot;
		tail.position.set(0, 2, -3);

		const caster = createCityCraftCaster(scene, pivot, [body, tail], hullMat, () => true);
		caster.meshes();
		settle(scene, caster, POSE_SETTLE_FRAMES);
		const [standIn] = caster.meshes();
		expect(standIn).toBeDefined();

		// Parked Guardian on the street at (0, 2, 0); pilot on a rooftop 130 m away at (130, 24, 0).
		pivot.position.set(0, 2, 0);
		const pilotFocus = { x: 130, y: 24, z: 0 };
		const forward = new Vector3(1, 0, 0);
		const cascades = cascadesFor(false, true);
		const raw = new Float32Array(16);
		const inSquare = inSquareOf(raw);
		const center: [number, number, number] = [0, 0, 0];

		// Cascade 0 (tight 70 m square around the pilot): parked craft is outside -> culled.
		cascadeCenter(center, pilotFocus, forward, cascades[0]!);
		lightMatrix(raw, CITY_LOOK.key, center, cascades[0]!);
		standIn!.computeWorldMatrix(true);
		expect(inSquare(standIn!)).toBe(false);

		// Cascade 1 (wide 380 m square): parked craft is inside -> kept in 1 draw.
		cascadeCenter(center, pilotFocus, forward, cascades[1]!);
		lightMatrix(raw, CITY_LOOK.key, center, cascades[1]!);
		standIn!.computeWorldMatrix(true);
		expect(inSquare(standIn!)).toBe(true);

		// Pilot walks back to the parked machine: Cascade 0 takes it in again.
		cascadeCenter(center, { x: 10, y: 2, z: 0 }, forward, cascades[0]!);
		lightMatrix(raw, CITY_LOOK.key, center, cascades[0]!);
		standIn!.computeWorldMatrix(true);
		expect(inSquare(standIn!)).toBe(true);

		caster.dispose();
	});
});
