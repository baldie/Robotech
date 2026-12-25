// The Earth town's garages (#2902), stand-ins: plain blocks on the very boxes
// the pilot and the Cyclone meet (core/earth/garage), in one flat colour, their
// doors a shade off it. Shut and dark until one opens: then its door rolls up
// into its head and the lamp over it comes on, amber, to be seen down a street.
//
// Render only reads: which are open, and since when, is the run's.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Box } from '../../core/collision/proxy';
import {
	doorUp,
	garageBoxes,
	garageFront,
	type Garage,
	type Garages
} from '../../core/earth/garage';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { rgb, type RGB } from './geometry';
import { cityHaze } from './hazePlugin';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** taste:materials, a stand-in's: not yet seen by David. */
export const GARAGE_LOOK = {
	walls: rgb('#b3aa98'),
	door: rgb('#8f8778'),
	/** A door's slats (m). */
	slat: 0.42,
	/** The lamp over the door: half its size (m), and how far up. */
	lamp: { half: [0.35, 0.09, 0.09], up: 2.72 }
} as const;

export interface GarageView {
	readonly meshes: readonly Mesh[];
	frame(garages: Garages | undefined, clock: number, eye: Vec3): void;
	dispose(): void;
}

export function createGarageView(
	scene: Scene,
	at: readonly Garage[],
	look: CityLook
): GarageView | null {
	if (!at.length) return null;
	const mat = material(scene, look, 'Garages', undefined, true);
	const amber = cityHaze(new StandardMaterial('Garage lamp', scene));
	amber.disableLighting = true;
	amber.emissiveColor = new Color3(1, 0.66, 0.2);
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
	const block = (g: ReturnType<typeof geometry>, { center: c, half: h }: Box, color: RGB) =>
		g.box([c.x, c.y, c.z], [h.x, h.y, h.z], color);
	const made = at.map((g) => ({ g, ...garageBoxes(g) }));
	const shells = geometry();
	for (const { shell } of made) for (const b of shell) block(shells, b, GARAGE_LOOK.walls);
	const walls = mesh('Garages', shells);
	const doors = made.map(({ door: { center: c, half: h } }, k) => {
		// Hung from its top edge, so that rolling it up is a scale.
		const g = geometry();
		const slats = Math.round((h.y * 2) / GARAGE_LOOK.slat);
		const each = h.y / slats;
		for (let i = 0; i < slats; i++)
			g.box([0, -each * (2 * i + 1), 0], [h.x, each, h.z], GARAGE_LOOK.door);
		const m = mesh(`Garage door ${k}`, g);
		m.position.set(c.x, c.y + h.y, c.z);
		return m;
	});
	const lamps = made.map(({ g }, k) => {
		const [x, y, z] = GARAGE_LOOK.lamp.half;
		const body = geometry();
		body.box([0, 0, 0], [x, y, z], [1, 1, 1]);
		const m = mesh(`Garage lamp ${k}`, body);
		const front = garageFront(g, z);
		m.position.set(front.x, GARAGE_LOOK.lamp.up, front.z);
		m.rotation.y = g.yaw;
		m.material = amber;
		m.setEnabled(false);
		return m;
	});
	castShadow(scene, [walls, ...doors]);
	noShadow(lamps, 'vfx');
	const eyeAt = new Vector3();
	return {
		meshes: [walls, ...doors, ...lamps],
		frame(garages, clock, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			doors.forEach((door, k) => {
				const o = garages?.open.find((d) => d.garage === k);
				const up = o ? doorUp(o, clock) : 0;
				// Rolled up, a last hand's breadth shows under its head.
				door.scaling.y = 1 - 0.96 * up;
				lamps[k]!.setEnabled(!!o && clock >= o.atMs);
			});
		},
		dispose() {
			for (const m of [walls, ...doors, ...lamps]) m.dispose();
			mat.dispose();
			amber.dispose();
		}
	};
}
