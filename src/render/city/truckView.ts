// The Earth town's trucks (#2903), stand-ins: a plain box truck on the very
// boxes the pilot and the Cyclone meet (core/earth/trucks), in one flat colour,
// beside a blue pole with the depots' own blue light on top (./beacons), which
// means a shop here as it does in the city. The tailgate swings down off the
// bed's edge and hangs there, and the shutter over it rolls up, on a few plain
// boxes inside.
//
// Render only reads: how far down each tailgate is, is the run's.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { TRUCK, truckBoxes, truckTail, type Truck, type Trucks } from '../../core/earth/trucks';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { createBeacons } from './beacons';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** taste:materials, a stand-in's: not yet seen by David. */
export const TRUCK_LOOK = {
	body: rgb('#8d9384'),
	leaf: rgb('#737a6c'),
	inside: rgb('#4b5048'),
	goods: rgb('#a3947a'),
	pole: rgb('#2f6fd0'),
	/** Its walls, floor and head, and how far in its load is seen (m). */
	wall: 0.08,
	deep: 1.7,
	/** The tailgate: its height, thickness and how far off the tail it hangs (m). */
	gate: { tall: 0.95, thick: 0.06, off: 0.04 }
} as const;

/** What is in the back (m): right of the middle, in from the tail, and half sizes; on the bed or on one another. */
const LOAD = [
	{ right: -0.68, in: 0.6, up: 0, half: [0.36, 0.34, 0.4] },
	{ right: -0.62, in: 0.62, up: 0.68, half: [0.27, 0.2, 0.3] },
	{ right: 0.16, in: 0.75, up: 0, half: [0.34, 0.24, 0.38] },
	{ right: 0.78, in: 0.5, up: 0, half: [0.2, 0.55, 0.22] },
	{ right: 0.3, in: 1.35, up: 0, half: [0.62, 0.72, 0.2] }
] as const;

export interface TruckView {
	readonly meshes: readonly Mesh[];
	frame(trucks: Trucks | undefined, eye: Vec3): void;
	dispose(): void;
}

export function createTruckView(
	scene: Scene,
	at: readonly Truck[],
	look: CityLook
): TruckView | null {
	if (!at.length) return null;
	const mat = material(scene, look, 'Trucks', undefined, true);
	const mesh = (name: string, g: Geometry) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const { wide, long, cab, cabTall, tall, bed } = TRUCK;
	const { wall, deep, gate } = TRUCK_LOOK;
	const half = wide / 2;
	const tail = long / 2;
	// One truck in its own frame, tail to +z: the box is drawn as deep as its load, solid past that.
	const g = geometry();
	const block = (
		x: readonly [number, number],
		y: readonly [number, number],
		z: readonly [number, number],
		color = TRUCK_LOOK.body
	) =>
		g.box(
			[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2],
			[(x[1] - x[0]) / 2, (y[1] - y[0]) / 2, (z[1] - z[0]) / 2],
			color
		);
	const inner = tail - deep;
	block([-half, half], [0, cabTall], [-tail, cab - tail]);
	block([-half, half], [0, tall], [cab - tail, inner]);
	block([-half, half], [0, bed], [inner, tail]);
	block([-half, wall - half], [bed, tall], [inner, tail]);
	block([half - wall, half], [bed, tall], [inner, tail]);
	block([wall - half, half - wall], [tall - wall, tall], [inner, tail]);
	block([wall - half, half - wall], [bed, tall - wall], [inner, inner + 0.02], TRUCK_LOOK.inside);
	for (const { right, in: inward, up, half: h } of LOAD)
		g.box([right, bed + up + h[1], tail - inward], [...h], TRUCK_LOOK.goods);
	const bodies = at.map((t, k) => {
		const m = k ? mesh(`Truck ${k}`, g) : mesh('Truck 0', g);
		m.position.set(t.x, 0, t.z);
		m.rotation.y = t.yaw;
		return m;
	});
	const posts = geometry();
	for (const t of at) {
		const { center: c, half: h } = truckBoxes(t).pole;
		posts.box([c.x, c.y, c.z], [h.x, h.y, h.z], TRUCK_LOOK.pole);
	}
	const poles = mesh('Trucks: poles', posts);
	// Hung from the bed's edge, standing up across the back while shut.
	const leaf = geometry();
	leaf.box([0, gate.tall / 2, 0], [half, gate.tall / 2, gate.thick / 2], TRUCK_LOOK.leaf);
	const gates = at.map((t, k) => {
		const m = mesh(`Truck tailgate ${k}`, leaf);
		const { x, z } = truckTail(t, gate.off);
		m.position.set(x, bed, z);
		m.rotation.y = t.yaw;
		return m;
	});
	// ...and the shutter over it from the box's head, so rolling it up is a scale.
	const roll = geometry();
	const drop = tall - wall - bed;
	roll.box([0, -drop / 2, 0], [half - wall, drop / 2, 0.02], TRUCK_LOOK.leaf);
	const shutters = at.map((t, k) => {
		const m = mesh(`Truck shutter ${k}`, roll);
		const { x, z } = truckTail(t, -0.05);
		m.position.set(x, tall - wall, z);
		m.rotation.y = t.yaw;
		return m;
	});
	const made = [...bodies, poles, ...gates, ...shutters];
	castShadow(scene, made);
	const blue = createBeacons(
		scene,
		at.map(({ pole: { x, z } }, i) => ({
			x,
			y: TRUCK.pole.tall + 0.2,
			z,
			phase: (i * 0.37) % 1
		})),
		'blue',
		'Trucks: blue lights'
	)!;
	// Blinked on the frame clock, as the city's are.
	let seconds = 0;
	const clock = scene.onBeforeRenderObservable.add(() => {
		seconds += Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
		blue.setTime(seconds);
	});
	const eyeAt = new Vector3();
	return {
		meshes: [...made, blue.mesh],
		frame(trucks, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			blue.setEye(eyeAt);
			gates.forEach((m, k) => {
				const down = trucks?.gates[k] ?? 0;
				// Right round, to hang under the bed.
				m.rotation.x = Math.PI * down;
				shutters[k]!.scaling.y = 1 - 0.95 * down;
			});
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(clock);
			for (const m of made) m.dispose();
			blue.mesh.material?.dispose();
			blue.mesh.dispose();
			mat.dispose();
		}
	};
}
