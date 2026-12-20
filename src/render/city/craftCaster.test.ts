import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { setCraftMeshes, shadowOnly } from '../casters';
import { auditShadows } from '../shadowPolicy';
import { createCityCraftCaster } from './craftCaster';
import { inSquareOf } from './foeCasters';
import { CITY_LOOK } from './looks';
import { cascadeCenter, cascadesFor, lightMatrix } from './shadowMath';

function advanceFrame(scene: Scene): void {
	(scene as unknown as { _frameId: number })._frameId = scene.getFrameId() + 1;
}

describe('createCityCraftCaster (#2207)', () => {
	it('merges held craft parts into one position-only stand-in and falls back live while a part moves', () => {
		const scene = new Scene(new NullEngine());
		const hullMat = new StandardMaterial('City shadow hull', scene);
		const pivot = new TransformNode('Flight pivot', scene);
		const heading = new TransformNode('Aircraft alignment', scene);
		heading.parent = pivot;
		const wingL = CreateBox('wingL', { size: 2 }, scene);
		wingL.parent = heading;
		wingL.position.set(-4, 1, 0);
		wingL.material = new StandardMaterial('wing mat', scene);
		const wingR = CreateBox('wingR', { size: 2 }, scene);
		wingR.parent = heading;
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

		// Frame 1: pose held -> bakes once, but waits until the caster shader is ready.
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);
		expect(bakes).toBe(1);

		// Frame 2: shader ready -> 1 merged stand-in mesh with both parts' triangles.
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

		// Moving the flight pivot alone keeps the merged stand-in without re-baking.
		pivot.position.set(50, 20, -30);
		advanceFrame(scene);
		expect(caster.meshes()).toEqual([standIn]);
		expect(bakes).toBe(1);

		// Moving a part under the pivot (transformation / gear) falls back to live parts immediately.
		wingR.position.set(6, 2, 0);
		advanceFrame(scene);
		expect(caster.meshes()).toEqual(parts);

		// Next held frame re-bakes the new pose and stands in again.
		advanceFrame(scene);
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
		advanceFrame(scene);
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
		advanceFrame(scene);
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
