import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { GARAGE, garagePlan, type Garage } from '../../core/earth/garage';
import { auditShadows } from '../shadowPolicy';
import { coplanarOverlaps } from './coplanar';
import { createGarageView } from './garageView';
import { CITY_LOOK } from './looks';

const EYE = { x: 0, y: 2, z: -6 };
const AT: Garage[] = [
	{ x: 10, z: 20, yaw: 0 },
	{ x: -30, z: 5, yaw: Math.PI / 2 }
];

describe('the garages, drawn (#2902)', () => {
	it('stand where core has them, cast, and open the one that opens alone', () => {
		const scene = new Scene(new NullEngine());
		const view = createGarageView(scene, AT, CITY_LOOK, 'old');
		expect(view, 'a view').not.toBeNull();
		const named = (name: string) => view!.meshes.find((m) => m.name === name)!;
		const shut = { spares: 1, open: [] };
		view!.frame(shut, 0, EYE);
		expect(auditShadows(scene)).toEqual([]);
		for (const [k, g] of AT.entries()) {
			const door = named(`Garage door ${k}`);
			door.computeWorldMatrix(true);
			const { minimumWorld: lo, maximumWorld: hi } = door.getBoundingInfo().boundingBox;
			const plan = garagePlan(g);
			expect(lo.y).toBeCloseTo(0, 5);
			expect(hi.y).toBeCloseTo(GARAGE.door, 5);
			for (const [v, a, b] of [
				[lo.x, plan.x0, plan.x1],
				[hi.x, plan.x0, plan.x1],
				[lo.z, plan.z0, plan.z1],
				[hi.z, plan.z0, plan.z1]
			] as const) {
				expect(v).toBeGreaterThanOrEqual(a - 0.05);
				expect(v).toBeLessThanOrEqual(b + 0.05);
			}
			expect(named(`Garage lamp ${k}`).isEnabled()).toBe(false);
			expect(named(`Garage kit ${k}`).isEnabled()).toBe(true);
		}
		// Taking a kit hides its rack's toolbox and shows the carried one.
		view!.frame(shut, 0, EYE, { x: 10, y: 0, z: 20, facing: 0 }, [], (k) => k !== 0);
		expect(named('Garage kit 0').isEnabled()).toBe(false);
		expect(named('Garage kit 1').isEnabled()).toBe(true);
		expect(named('Garages: carried toolkit').isEnabled()).toBe(true);
		view!.frame({ spares: 0, open: [{ garage: 1, atMs: 0 }] }, GARAGE.doorMs, EYE);
		expect(named('Garage door 0').scaling.y).toBe(1);
		expect(named('Garage door 1').scaling.y).toBeLessThan(0.1);
		expect(named('Garage lamp 1').isEnabled()).toBe(true);
		view!.frame(shut, 0, EYE);
		expect(named('Garage door 1').scaling.y).toBe(1);
	});
	it('has no two faces fighting over one plane, door and lamp included (#3435)', () => {
		const scene = new Scene(new NullEngine());
		// Three stops: the ivy's height differs with each.
		const at: Garage[] = [...AT, { x: 60, z: -40, yaw: Math.PI }];
		const view = createGarageView(scene, at, CITY_LOOK, 'old')!;
		view.frame({ spares: 1, open: [] }, 0, EYE);
		for (const m of view.meshes) if (m.name.startsWith('Garage lamp')) m.setEnabled(true);
		const positions: number[] = [];
		for (const m of view.meshes.filter((m) => m.isEnabled())) {
			const world = m.computeWorldMatrix(true);
			const p = m.getVerticesData(VertexBuffer.PositionKind)!;
			for (const i of m.getIndices()!) {
				positions.push(
					...Vector3.TransformCoordinates(Vector3.FromArray(p, i * 3), world).asArray()
				);
			}
		}
		const found = coplanarOverlaps(
			positions,
			positions.slice(0, positions.length / 3).map((_, i) => i),
			{ limit: 1000 }
		).map(({ normal, at: p, area, apart }) => ({
			normal: normal.map(Math.round),
			at: p.map((v) => +v.toFixed(3)),
			area: +area.toFixed(3),
			apart: +apart.toFixed(4)
		}));
		expect(found).toEqual([]);
		view.dispose();
	});
});
