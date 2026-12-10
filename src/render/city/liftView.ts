// The lifts' doors (#465), beyond the shutters that are their leaves
// (shutterView, #420): the lit car behind them and the lamp over them. One
// mesh of `slots` pairs of quads, one draw call, unlit and flat like the
// shutters. The car is a quad between the core's face and the shutter: as the
// shutter slides up it shows a lit cab, light at the ceiling falling to the
// floor, not the core's bare wall. The lamp is a strip over the head, amber
// while the doors are shut, green as they open: there is a lift here, and
// it is here. Nothing is cut in the core, so nothing there changes.
import { Color3 } from '@babylonjs/core/Maths/math';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { DrawnShutter } from '../../core/city/shutters';
import { decalDepth } from '../decalDepth';
import { WORLD_GROUP } from '../groups';
import { SHUTTER_PROUD } from './shutterView';

/** The car's face stands half as proud as the shutter: in front of the core, behind the doors. */
export const CAR_PROUD = SHUTTER_PROUD / 2;
/** The lamp over the head: this high (m) and this far over it, and as wide as the doorway's middle half. */
export const LAMP = { height: 0.12, over: 0.12 } as const;

/** The car's light, ceiling to floor, and the lamp's two colours (linear-ish sRGB, as painted). */
export const LIFT_COLOURS = {
	ceiling: [0.96, 0.93, 0.82],
	floor: [0.38, 0.4, 0.44],
	waiting: [1, 0.62, 0.12],
	here: [0.35, 0.95, 0.45]
} as const;

export interface LiftView {
	/** These lift doors' cars and lamps (at most the view's slots), or none. */
	frame(doors: readonly DrawnShutter[]): void;
	readonly triangles: number;
	dispose(): void;
}

export function createLiftView(scene: Scene, slots: number): LiftView {
	const quads = slots * 2;
	const positions = new Float32Array(quads * 4 * 3);
	const colors = new Float32Array(quads * 4 * 4).fill(1);
	const indices: number[] = [];
	for (let q = 0; q < quads; q++) {
		const i = q * 4;
		indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
	}
	const mesh = new Mesh('Lifts', scene);
	const data = new VertexData();
	data.positions = positions;
	data.colors = colors;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	const material = new StandardMaterial('Lifts', scene);
	material.disableLighting = true;
	material.emissiveColor = Color3.White();
	material.diffuseColor = Color3.Black();
	material.specularColor = Color3.Black();
	material.backFaceCulling = false;
	// A few centimetres off its wall: past a kilometre that is under a depth step (#486).
	decalDepth(material);
	mesh.material = material;

	const paint = (q: number, k: number, c: readonly number[]) => {
		const o = (q * 4 + k) * 4;
		colors[o] = c[0]!;
		colors[o + 1] = c[1]!;
		colors[o + 2] = c[2]!;
		colors[o + 3] = 1;
	};

	return {
		triangles: quads * 2,
		frame(doors) {
			const n = Math.min(doors.length, slots);
			if (!n) {
				mesh.setEnabled(false);
				return;
			}
			positions.fill(0);
			for (let s = 0; s < n; s++) {
				const { door, open } = doors[s]!;
				const [ox, oz] = door.out;
				// The car: the doorway, just off the core's face.
				const cx = ox * CAR_PROUD,
					cz = oz * CAR_PROUD;
				const ax = door.a[0] + cx,
					az = door.a[1] + cz,
					bx = door.b[0] + cx,
					bz = door.b[1] + cz;
				const car = s * 2;
				positions.set(
					[ax, door.y0, az, bx, door.y0, bz, bx, door.y1, bz, ax, door.y1, az],
					car * 12
				);
				paint(car, 0, LIFT_COLOURS.floor);
				paint(car, 1, LIFT_COLOURS.floor);
				paint(car, 2, LIFT_COLOURS.ceiling);
				paint(car, 3, LIFT_COLOURS.ceiling);
				// The lamp: the middle half of the doorway's width, over its head, as proud as the shutter.
				const px = ox * SHUTTER_PROUD,
					pz = oz * SHUTTER_PROUD;
				const l0 = 0.25,
					l1 = 0.75;
				const lx0 = door.a[0] + (door.b[0] - door.a[0]) * l0 + px,
					lz0 = door.a[1] + (door.b[1] - door.a[1]) * l0 + pz,
					lx1 = door.a[0] + (door.b[0] - door.a[0]) * l1 + px,
					lz1 = door.a[1] + (door.b[1] - door.a[1]) * l1 + pz;
				const y0 = door.y1 + LAMP.over,
					y1 = y0 + LAMP.height;
				const lamp = car + 1;
				positions.set([lx0, y0, lz0, lx1, y0, lz1, lx1, y1, lz1, lx0, y1, lz0], lamp * 12);
				const c = open > 0 ? LIFT_COLOURS.here : LIFT_COLOURS.waiting;
				for (let k = 0; k < 4; k++) paint(lamp, k, c);
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			mesh.setEnabled(true);
		},
		dispose() {
			mesh.dispose();
			material.dispose();
		}
	};
}
