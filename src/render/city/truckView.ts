// The Earth town's trucks (#2903): Lunk's own (#3151, ./truckModel) where core
// stands them (core/earth/trucks), each beside a blue pole with the depots' own
// blue light on top (./beacons), which means a shop here as it does in the city.
// If the model cannot be fetched, plain blocks on the very boxes the pilot meets
// stand in, so there is always a shop to see.
//
// Render only reads: how far down each tailgate is, is the run's.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Box } from '../../core/collision/proxy';
import { TRUCK, truckBoxes, truckTail, type Truck, type Trucks } from '../../core/earth/trucks';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { createBeacons } from './beacons';
import { rgb, type RGB } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';
import { createTruckModel, GATE_DROP, loadTruck, type TruckModel } from './truckModel';

/** taste:materials: the pole, and the stand-in's; not yet seen by David. */
export const TRUCK_LOOK = {
	pole: rgb('#2f6fd0'),
	body: rgb('#767a4e'),
	leaf: rgb('#5d6140'),
	/** The stand-in's tailgate (m): how tall and thick. */
	gate: { tall: 0.3, thick: 0.08 }
} as const;

export interface TruckView {
	/** What stands from the start: the poles and their lights. */
	readonly meshes: readonly Mesh[];
	/** Settles once there are trucks to see. */
	readonly ready: Promise<void>;
	frame(trucks: Trucks | undefined, eye: Vec3): void;
	dispose(): void;
}

/** `file` is a test's; the game fetches it. */
export function createTruckView(
	scene: Scene,
	at: readonly Truck[],
	look: CityLook,
	file: () => Promise<AssetContainer> = () => loadTruck(scene)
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
	const boxed = (name: string, boxes: readonly Box[], color: RGB) => {
		const g = geometry();
		for (const { center: c, half: h } of boxes) g.box([c.x, c.y, c.z], [h.x, h.y, h.z], color);
		return mesh(name, g);
	};
	const poles = boxed(
		'Trucks: poles',
		at.map((t) => truckBoxes(t).pole),
		TRUCK_LOOK.pole
	);
	castShadow(scene, [poles]);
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

	let from: AssetContainer | null = null;
	let trucks: readonly Pick<TruckModel, 'drop' | 'dispose'>[] = [];
	let disposed = false;
	const blocks = () =>
		at.map((t, k) => {
			const body = boxed(`Truck ${k}, stand-in`, truckBoxes(t).body, TRUCK_LOOK.body);
			const { tall, thick } = TRUCK_LOOK.gate;
			const g = geometry();
			g.box([0, tall / 2, thick / 2], [TRUCK.wide / 2, tall / 2, thick / 2], TRUCK_LOOK.leaf);
			const leaf = mesh(`Truck ${k}, stand-in tailgate`, g);
			const { x, z } = truckTail(t, 0);
			leaf.position.set(x, TRUCK.bed, z);
			leaf.rotation.y = t.yaw;
			castShadow(scene, [body, leaf]);
			return {
				drop: (down: number) => void (leaf.rotation.x = 2 * GATE_DROP * down),
				dispose() {
					body.dispose();
					leaf.dispose();
				}
			};
		});
	const ready = file().then(
		(loaded) => {
			if (disposed) return loaded.dispose();
			from = loaded;
			trucks = at.map((t, k) => {
				const model = createTruckModel(scene, loaded, `Truck ${k}`);
				model.root.position.set(t.x, 0, t.z);
				model.root.rotation.y = t.yaw;
				return model;
			});
		},
		(error: unknown) => {
			console.error("Lunk's truck could not load: blocks stand in", error);
			if (!disposed) trucks = blocks();
		}
	);
	const eyeAt = new Vector3();
	return {
		meshes: [poles, blue.mesh],
		ready,
		frame(run, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			blue.setEye(eyeAt);
			trucks.forEach((t, k) => t.drop(run?.gates[k] ?? 0));
		},
		dispose() {
			disposed = true;
			scene.onBeforeRenderObservable.remove(clock);
			for (const t of trucks) t.dispose();
			trucks = [];
			from?.dispose();
			poles.dispose();
			blue.mesh.material?.dispose();
			blue.mesh.dispose();
			mat.dispose();
		}
	};
}
