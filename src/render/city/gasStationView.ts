// The Earth town's whole gas stations (#4019, core/earth/gasStation): drawn from
// the very boxes that are solid, and their trim, in the town's inked cel shader.
// One mesh a station. As it comes down it shudders and sinks where its record has
// it, and its rubble (render/city/ruinView) takes its place.
//
// Render only reads. Colours are guesses (taste:materials), not yet seen by David.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import { placeRect } from '../../core/city/prefabs';
import { STATION_BOXES, type StationPaint } from '../../core/earth/gasStation';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { rgb, type RGB } from './geometry';
import type { CityLook } from './looks';
import { geometry, material } from './supplyView';

/** Faded by the sun, and whole. */
const PAINT: Readonly<Record<StationPaint, RGB>> = {
	concrete: rgb('#c9bea8'),
	wall: rgb('#e4d9bd'),
	white: rgb('#efe9da'),
	red: rgb('#c8493a'),
	steel: rgb('#8a9496'),
	glass: rgb('#7fa9b8'),
	lamp: rgb('#fff6d8'),
	yellow: rgb('#dfb13a'),
	wood: rgb('#a88762')
};

export interface GasStationView {
	readonly meshes: readonly Mesh[];
	/** Every frame: where the eye is, for the haze. */
	frame(eye: Vec3): void;
	/** Building `id` coming down: it stays drawn, for `move` to sink until `settle`. */
	fell(id: number): void;
	/** Puts it (dx, dy, dz) m from where it stood. */
	move(id: number, dx: number, dy: number, dz: number): void;
	/** It is rubble. */
	settle(id: number): void;
	/** A new run: every one stands. */
	reset(): void;
	dispose(): void;
}

/** The whole stations of `layout`; null in a town with none. */
export function createGasStationView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook
): GasStationView | null {
	const whole = layout.buildings.flatMap(({ prefab }, id) =>
		prefab?.whole ? [{ id, prefab }] : []
	);
	if (!whole.length) return null;
	const mat = material(scene, look, 'Gas stations', undefined, true);
	const byId = new Map<number, Mesh>();
	for (const { id, prefab: p } of whole) {
		const g = geometry();
		for (const b of STATION_BOXES) {
			const { x0, x1, z0, z1 } = placeRect(b, p.x, p.z, p.yaw);
			g.box(
				[(x0 + x1) / 2, p.y + (b.y0 + b.y1) / 2, (z0 + z1) / 2],
				[(x1 - x0) / 2, (b.y1 - b.y0) / 2, (z1 - z0) / 2],
				PAINT[b.paint]
			);
		}
		const mesh = new Mesh('Gas station', scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(mesh, false);
		mesh.setVerticesData('bary', g.bary, false, 3);
		mesh.material = mat;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		byId.set(id, mesh);
	}
	const meshes = [...byId.values()];
	castShadow(scene, meshes);
	const eyeAt = new Vector3();
	const stand = (mesh: Mesh) => {
		mesh.position.setAll(0);
		mesh.setEnabled(true);
	};
	return {
		meshes,
		frame(eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
		},
		fell() {},
		move(id, dx, dy, dz) {
			byId.get(id)?.position.set(dx, dy, dz);
		},
		settle(id) {
			byId.get(id)?.setEnabled(false);
		},
		reset: () => meshes.forEach(stand),
		dispose() {
			for (const mesh of meshes) mesh.dispose();
			mat.dispose();
		}
	};
}

type Falls = Pick<GasStationView, 'fell' | 'move' | 'settle' | 'reset'>;

/** The two views' buildings go down as one's (render/city/ruinView `prefabs`): each takes only its own. */
export const bothFall = (a: Falls | null, b: Falls): Falls =>
	a
		? {
				fell: (id) => [a, b].forEach((v) => v.fell(id)),
				move: (id, dx, dy, dz) => [a, b].forEach((v) => v.move(id, dx, dy, dz)),
				settle: (id) => [a, b].forEach((v) => v.settle(id)),
				reset: () => [a, b].forEach((v) => v.reset())
			}
		: b;
