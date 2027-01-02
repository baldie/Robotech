// The panels the Cyclone armour's missiles leave by (#4088): one on top of each engine housing
// outside its shoulder wheels (#3428). Its maker's housings are whole, so this is made here: a
// lid that stands up on its front edge, and under it two missiles in a dark well. Shut, nothing
// of it is drawn and the housing is as it was; open, both are one draw.
//
// Its shape and colours are guesses (taste:silhouettes), not yet seen by David.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { add, clamp, cross, dot, length, scale, sub, type Vec3 } from '../../core/math';
import { celCraft } from '../craftCel';
import { tagWorld } from '../groups';
import { casting } from '../shadowPolicy';
import type { SalvoPose } from './armourSalvo';
import { cityHaze } from './hazePlugin';

/** On its left housing, in the armour's own file (m): measured off its top. The right's is the mirror. */
export const PANEL = {
	x: [0.4, 0.565],
	z: [-0.42, -0.2],
	/** The well's foot, inside the housing, and its lip, just over it. */
	y: [1.8, 1.905],
	/** The lid: how thick (m), and how far round it stands (radians). */
	thick: 0.022,
	stands: 1.75,
	/** The missiles in it: their middles from its front (m), radius, and how far up their noses come. */
	noses: { at: [0.065, 0.16], radius: 0.05, tip: 0.1 }
} as const;
const PAINT = {
	shell: [0.4, 0.44, 0.63],
	/** The lid's inside, which the chase camera sees. */
	lining: [0.78, 0.13, 0.05],
	well: [0.015, 0.015, 0.025],
	body: [0.75, 0.76, 0.78],
	/** Their noses: the red of those in the air (#4532, ../missiles). */
	tip: [0.9, 0.008, 0.008]
} as const;
const SIDES = 6;

type Quad = readonly [Vec3, Vec3, Vec3, Vec3];
interface Face {
	readonly at: Quad;
	/** It faces away from here. */
	readonly from: Vec3;
	readonly paint: readonly number[];
}
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Both panels `open` of the way (0..1) with `left` missiles to go, in the armour's file: always as many faces. */
export function panelFaces(open: number, left: number): Face[] {
	const faces: Face[] = [];
	const [x0, x1] = PANEL.x;
	const [z0, z1] = PANEL.z;
	const [foot, lip] = PANEL.y;
	const top = foot + (lip - foot) * clamp(open * 3, 0, 1);
	const angle = PANEL.stands * open;
	const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
	for (const side of [0, 1]) {
		const m = side ? -1 : 1;
		const p = (x: number, y: number, z: number) => v3(x * m, y, z);
		const mid = p((x0 + x1) / 2, foot, (z0 + z1) / 2);
		const wall = (a: Vec3, b: Vec3): Quad => [a, b, { ...b, y: top }, { ...a, y: top }];
		const corners = [p(x0, foot, z0), p(x1, foot, z0), p(x1, foot, z1), p(x0, foot, z1)];
		corners.forEach((c, i) =>
			faces.push({ at: wall(c, corners[(i + 1) % 4]!), from: mid, paint: PAINT.shell })
		);
		const over = corners.map((c) => ({ ...c, y: top })) as unknown as Quad;
		faces.push({ at: over, from: mid, paint: PAINT.well });

		// ---- the lid, from its hinge along the front edge ----
		const far = z1 - z0;
		const lid = (back: number, up: number, x: number) =>
			p(x, top + back * sin + up * cos, z1 - back * cos + up * sin);
		const box = [0, PANEL.thick].map((up) => [
			lid(0, up, x0),
			lid(0, up, x1),
			lid(far, up, x1),
			lid(far, up, x0)
		]) as [Vec3[], Vec3[]];
		const heart = lid(far / 2, PANEL.thick / 2, (x0 + x1) / 2);
		const [under, outer] = box;
		faces.push({ at: under as unknown as Quad, from: heart, paint: PAINT.lining });
		faces.push({ at: outer as unknown as Quad, from: heart, paint: PAINT.shell });
		for (let i = 0; i < 4; i++) {
			const j = (i + 1) % 4;
			faces.push({
				at: [under[i]!, under[j]!, outer[j]!, outer[i]!],
				from: heart,
				paint: PAINT.shell
			});
		}

		// ---- the missiles still in it: they leave from its left and its right in turn ----
		PANEL.noses.at.forEach((behind, k) => {
			const there = left > 3 - (2 * k + side) ? open : 0;
			const { radius, tip } = PANEL.noses;
			const [cx, cz] = [(x0 + x1) / 2, z1 - behind];
			const [low, neck, point] = [foot, top - 0.01 + 0.03 * there, top - 0.01 + tip * there];
			const r = there ? radius : 0;
			const ring = (i: number, y: number) => {
				const a = (2 * Math.PI * i) / SIDES;
				return p(cx + r * Math.cos(a), y, cz + r * Math.sin(a) * 0.9);
			};
			const inside = p(cx, low, cz);
			const nose = p(cx, there ? point : low, cz);
			const shoulder = there ? neck : low;
			for (let i = 0; i < SIDES; i++) {
				const [a, b] = [ring(i, shoulder), ring(i + 1, shoulder)];
				faces.push({ at: [ring(i, low), ring(i + 1, low), b, a], from: inside, paint: PAINT.body });
				faces.push({ at: [a, b, nose, nose], from: inside, paint: PAINT.tip });
			}
		});
	}
	return faces;
}

/** Which way a face looks: away from what it is round. */
function facing({ at: [a, b, c, d], from }: Face): Vec3 {
	const n = cross(sub(c, a), sub(d, b));
	const size = length(n);
	if (size < 1e-9) return v3(0, 1, 0);
	const middle = scale(add(add(a, b), add(c, d)), 0.25);
	return scale(n, (dot(n, sub(middle, from)) < 0 ? -1 : 1) / size);
}

export interface ArmourPanels {
	readonly mesh: AbstractMesh;
	/** As the stance has them; undefined, or shut, for nothing drawn. */
	frame(salvo: SalvoPose | undefined): void;
	dispose(): void;
}

/** On `pack`, the joint of what is on its back, which stands at `seat` in the armour's file. */
export function createArmourPanels(scene: Scene, pack: TransformNode, seat: Vec3): ArmourPanels {
	const mesh = new Mesh('Cyclone missile panels', scene);
	const first = panelFaces(1, 4);
	const positions = new Float32Array(first.length * 12);
	const normals = new Float32Array(first.length * 12);
	const shape = (open: number, left: number) => {
		panelFaces(open, left).forEach((face, f) => {
			const n = facing(face);
			face.at.forEach((p, c) => {
				const i = (f * 4 + c) * 3;
				positions.set([p.x - seat.x, p.y - seat.y, p.z - seat.z], i);
				normals.set([n.x, n.y, n.z], i);
			});
		});
	};
	shape(1, 4);
	const data = new VertexData();
	data.positions = positions;
	data.normals = normals;
	data.colors = first.flatMap(({ paint }) => [0, 1, 2, 3].flatMap(() => [...paint, 1]));
	data.indices = first.flatMap((_, f) => [0, 1, 2, 0, 2, 3].map((c) => f * 4 + c));
	data.applyToMesh(mesh, true);
	const paint = new PBRMaterial('Cyclone missile panels', scene);
	paint.metallic = 0;
	paint.roughness = 0.6;
	// Its lids are seen from both sides, and either way up.
	paint.backFaceCulling = false;
	mesh.material = paint;
	mesh.isPickable = false;
	mesh.parent = pack;
	tagWorld([mesh]);
	cityHaze(paint);
	celCraft([mesh]);
	// With the rest of the ridden Cyclone (./cycloneView's caster).
	casting([mesh]);
	mesh.setEnabled(false);
	let [was, had] = [0, 0];
	return {
		mesh,
		frame(salvo) {
			const open = salvo?.open ?? 0;
			const left = Math.min(4, salvo?.left ?? 0);
			const on = open > 0.01;
			if (mesh.isEnabled(false) !== on) mesh.setEnabled(on);
			if (!on || (open === was && left === had)) return;
			[was, had] = [open, left];
			shape(open, left);
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
		},
		dispose: () => mesh.dispose(false, true)
	};
}
