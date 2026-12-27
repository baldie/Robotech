// The Earth town's swing doors, drawn (#3366): where core has their leaves.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { fromLeaf, SHUT, SWING, type SwingDoor } from '../../core/earth/swingDoors';
import { townDoors } from '../../core/earth/swingDoorStep';
import { townLayout } from '../../core/earth/town';
import { auditShadows } from '../shadowPolicy';
import { CITY_LOOK } from './looks';
import { createSwingDoorView, finishOf, SWING_DOOR_LOOK } from './swingDoorView';

const layout = townLayout(5);
const doors = townDoors(layout);
const EYE = { x: 0, y: 2, z: 0 };
const made = () => {
	const scene = new Scene(new NullEngine());
	return { scene, view: createSwingDoorView(scene, layout, doors, CITY_LOOK)! };
};
/** A mesh's drawn corners, in the world. */
function corners(m: Mesh): Vector3[] {
	const world = m.computeWorldMatrix(true);
	const at = m.getVerticesData(VertexBuffer.PositionKind)!;
	return [...new Set(m.getIndices()!)].map((i) =>
		Vector3.TransformCoordinates(Vector3.FromArray(at, i * 3), world)
	);
}

describe('the swing doors, drawn (#3366)', () => {
	it('stand shut in every doorway, in one mesh, filling it and nothing past its frame', () => {
		const { scene, view } = made();
		view.frame(undefined, EYE);
		expect(view.meshes).toHaveLength(1);
		expect(view.moving).toHaveLength(0);
		expect(auditShadows(scene)).toEqual([]);
		const all = corners(view.meshes[0]!);
		const { wide } = SWING_DOOR_LOOK.frame;
		for (const { door } of doors) {
			const [mx, mz] = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
			const own = all.filter((p) => Math.hypot(p.x - mx, p.z - mz) < 2);
			const along = own.map((p) => Math.abs((p.x - mx) * door.out[1] - (p.z - mz) * door.out[0]));
			expect(Math.max(...along)).toBeCloseTo(1.2 + wide, 3);
			expect(Math.min(...own.map((p) => p.y))).toBeCloseTo(door.y0, 3);
			expect(Math.max(...own.map((p) => p.y))).toBeCloseTo(door.y1 + wide, 3);
		}
	});

	it('swing where core has them, casting, and are back in the one mesh once shut', () => {
		const { scene, view } = made();
		const all = () => view.meshes[0]!.getTotalIndices();
		view.frame(undefined, EYE);
		const shut = all();
		for (const [k, angle] of [
			[0, -1.2],
			[3, 1.9],
			[8, -2.4]
		] as const) {
			const moved: SwingDoor = { at: k, leaves: [{ angle, speed: 0 }, SHUT] };
			view.frame([moved], EYE);
			expect(all()).toBeLessThan(shut);
			expect(view.moving).toHaveLength(2);
			expect(auditShadows(scene)).toEqual([]);
			view.moving.forEach((m, i) => {
				const side = i as 0 | 1;
				const { door } = doors[k]!;
				for (const p of corners(m))
					expect(fromLeaf(door, side, moved.leaves[side].angle, p.x, p.z).off).toBeLessThan(
						SWING.thick / 2 + 0.04
					);
			});
		}
		view.frame(undefined, EYE);
		expect([all(), view.moving.length]).toEqual([shut, 0]);
	});

	it('go with a house that falls, and are back with the next run', () => {
		const { view } = made();
		const all = () => view.meshes[0]!.getTotalIndices();
		view.frame(undefined, EYE);
		const whole = all();
		view.fell(doors[0]!.building);
		view.frame([{ at: 0, leaves: [{ angle: 1, speed: 0 }, SHUT] }], EYE);
		expect(all()).toBeLessThan(whole);
		expect(view.moving).toHaveLength(0);
		view.stand();
		view.frame(undefined, EYE);
		expect(all()).toBe(whole);
	});

	it('are never the colour of the wall they hang in, and a back door is bare boards', () => {
		for (const town of doors) {
			const { style } = finishOf(layout, town);
			expect(style === 'boards').toBe(!!town.door.back);
		}
		expect(new Set(doors.map((d) => finishOf(layout, d).wood.join())).size).toBeGreaterThan(3);
	});
});
