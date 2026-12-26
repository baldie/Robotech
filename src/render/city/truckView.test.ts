// Lunk's truck (#3151), as the baked file draws it: where core stands it, at core's size.
import { readFileSync } from 'node:fs';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { reachOf } from '../../core/collision/reach';
import { TRUCK, truckBoxes, truckPlan, type Truck } from '../../core/earth/trucks';
import { auditShadows } from '../shadowPolicy';
import { CITY_LOOK } from './looks';
import { createTruckModel, loadTruck, TRUCK_URL } from './truckModel';
import { createTruckView } from './truckView';

const FILE = `public${TRUCK_URL}`;
const data = `data:;base64,${readFileSync(FILE).toString('base64')}`;
/** Past the hinge (m), where the tailgate comes down over what sticks out under it. */
const BEHIND = 2;
const EYE = { x: 0, y: 2, z: -6 };
const AT: Truck[] = [
	{ x: 10, z: 20, yaw: 0, pole: { x: 12, z: 22 } },
	{ x: -30, z: 5, yaw: Math.PI / 2, pole: { x: -28, z: 7 } }
];

/** Every corner of `mesh`, in the world. */
function corners(mesh: AbstractMesh): Vector3[] {
	for (let n = mesh.parent; n; n = n.parent) n.computeWorldMatrix(true);
	const world = mesh.computeWorldMatrix(true);
	const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	return Array.from({ length: at.length / 3 }, (_, i) =>
		Vector3.TransformCoordinates(Vector3.FromArray(at, i * 3), world)
	);
}
const span = (points: readonly Vector3[]) => ({
	lo: points.reduce((a, b) => Vector3.Minimize(a, b)),
	hi: points.reduce((a, b) => Vector3.Maximize(a, b))
});

/** Edges of the mesh, its corners welded, that only one face has: a hole's rim. */
function openEdges(mesh: AbstractMesh): number {
	const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	const key = (i: number) => [0, 1, 2].map((k) => Math.round(at[i * 3 + k]! * 2000)).join();
	const edges = new Map<string, number>();
	const index = mesh.getIndices()!;
	for (let f = 0; f < index.length; f += 3) {
		const c = [0, 1, 2].map((k) => key(index[f + k]!));
		if (new Set(c).size < 3) continue;
		for (let k = 0; k < 3; k++) {
			const e = [c[k]!, c[(k + 1) % 3]!].sort().join('|');
			edges.set(e, (edges.get(e) ?? 0) + 1);
		}
	}
	return [...edges.values()].filter((n) => n === 1).length;
}

beforeAll(async () => void (await loadInBabylon(FILE)));

describe('Lunk’s truck, its file (#3151)', () => {
	const scene = new Scene(new NullEngine());
	const one = async () => createTruckModel(scene, await loadTruck(scene, data), 'Truck');
	const part = (m: Awaited<ReturnType<typeof one>>, name: string) =>
		m.meshes.find((x) => x.name.startsWith(name))!;

	it('is as big as core says, and stands on its wheels, tail behind', async () => {
		const model = await one();
		const { lo, hi } = span(model.meshes.flatMap(corners));
		expect(hi.x - lo.x).toBeCloseTo(TRUCK.wide, 1);
		expect(Math.abs(hi.z - lo.z - TRUCK.long)).toBeLessThan(0.03);
		expect(hi.y).toBeCloseTo(TRUCK.cabTall, 1);
		expect(lo.y).toBeCloseTo(0, 2);
		expect(span(corners(part(model, 'Tailgate'))).lo.z).toBeGreaterThan(1.5);
		// Nothing of it stands out of what is solid by more than a hand.
		const boxes = truckBoxes({ x: 0, z: 0, yaw: 0, pole: { x: 9, z: 9 } }).body;
		for (const p of model.meshes.flatMap(corners)) {
			const out = Math.min(
				...boxes.map((b) => {
					const r = reachOf(b);
					return Math.max(
						Math.abs(p.x - b.center.x) - r.x,
						Math.abs(p.y - b.center.y) - r.y,
						Math.abs(p.z - b.center.z) - r.z
					);
				})
			);
			expect(out, `${p}`).toBeLessThan(0.12);
		}
		model.dispose();
	});

	it('has no holes, where the tailgate was cut or anywhere', async () => {
		const model = await one();
		for (const mesh of model.meshes) expect(openEdges(mesh), mesh.name).toBeLessThan(5);
		expect(openEdges(part(model, 'Tailgate'))).toBe(0);
		model.dispose();
	});

	it('drops its tailgate level, clear of the exhausts and the lights under it', async () => {
		const model = await one();
		const gate = part(model, 'Tailgate');
		const shut = span(corners(gate));
		expect(shut.lo.y).toBeGreaterThan(TRUCK.bed - 0.02);
		expect(shut.hi.y).toBeGreaterThan(TRUCK.bed + 0.2);
		const under = corners(part(model, 'Truck')).filter(
			(p) => Math.abs(p.x) < 0.6 && p.z > BEHIND && p.y < TRUCK.bed + 0.1
		);
		expect(under.length).toBeGreaterThan(20);
		for (const k of [0.25, 0.5, 0.75, 1]) {
			model.drop(k);
			const { lo } = span(corners(gate).filter((p) => p.z > BEHIND));
			const highest = Math.max(...under.map((p) => p.y));
			expect(lo.y, `at ${k}`).toBeGreaterThan(highest);
		}
		const down = span(corners(gate));
		expect(down.hi.y).toBeLessThan(shut.hi.y - 0.08);
		expect(down.hi.z).toBeGreaterThan(shut.hi.z + 0.08);
		model.dispose();
	});
});

describe('the trucks, drawn (#2903, #3151)', () => {
	const named = (scene: Scene, name: string) => scene.meshes.filter((m) => m.name.startsWith(name));

	it('stand on their own plans under a blue light, cast, and open the one that opens alone', async () => {
		const scene = new Scene(new NullEngine());
		const view = createTruckView(scene, AT, CITY_LOOK, () => loadTruck(scene, data))!;
		view.frame({ gates: [0, 0] }, EYE);
		await view.ready;
		view.frame({ gates: [0, 1] }, EYE);
		expect(auditShadows(scene)).toEqual([]);
		const gates = named(scene, 'Tailgate').map((m) => span(corners(m)));
		expect(gates).toHaveLength(2);
		expect(gates[0]!.hi.y).toBeGreaterThan(gates[1]!.hi.y + 0.08);
		const bodies = named(scene, 'Truck').filter((m) => m.getTotalVertices() > 1000);
		AT.forEach((t, k) => {
			const { lo, hi } = span(corners(bodies[k]!));
			const plan = truckPlan(t);
			expect(lo.x).toBeGreaterThan(plan.x0 - 0.05);
			expect(hi.x).toBeLessThan(plan.x1 + 0.05);
			expect(lo.z).toBeGreaterThan(plan.z0 - 0.05);
			expect(hi.z).toBeLessThan(plan.z1 + 0.05);
		});
		expect(span(corners(view.meshes[0]!)).hi.y).toBeGreaterThan(TRUCK.pole.tall - 1);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});

	it('are plain blocks where the model cannot be fetched, and still open', async () => {
		const scene = new Scene(new NullEngine());
		const said = vi.spyOn(console, 'error').mockImplementation(() => {});
		const view = createTruckView(scene, AT, CITY_LOOK, () => Promise.reject(new Error('gone')))!;
		await view.ready;
		expect(said).toHaveBeenCalledOnce();
		said.mockRestore();
		view.frame({ gates: [0, 1] }, EYE);
		const gates = named(scene, 'Truck').filter((m) => m.name.endsWith('tailgate'));
		expect(gates).toHaveLength(2);
		const [shut, down] = gates.map((m) => span(corners(m)));
		expect(shut!.hi.y).toBeGreaterThan(down!.hi.y + 0.1);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});
});
