// The Cyclone's stand-in (#2894): plain blocks made in code at the bike's true
// size (core/drive/cyclone CYCLONE_SIZE), in one flat colour, with two wheels
// that turn. Plain on purpose: the real model is #2910's and David is finding
// it, so nothing here is dressed up. Drawn where core says it is, ridden or
// standing (driveView.ts); render only reads.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { CYCLONE_SADDLE, type CarTilt } from '../../core/drive';
import { multiply, type Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** The stand-in's one colour, and its wheels (m): their radius, and how far each stands from the middle. */
export const STAND_IN = {
	color: rgb('#8c949c'),
	wheel: 0.33,
	axle: 0.87,
	/** Standing with nobody on it, it leans this far onto its stand, to its left (radians). */
	stand: 0.14,
	/** Blown (#2902): burnt this colour, and over on its side. */
	burnt: rgb('#2b2927'),
	fallen: { roll: 1.36, lift: 0.14 }
} as const;

/** Its body: a frame, a tail to sit on, a fork, a cowl and the bars. */
export function cycloneBody(): Geometry {
	const g = geometry();
	const c = STAND_IN.color;
	const bars = { y: CYCLONE_SADDLE.bars.up, z: CYCLONE_SADDLE.ahead + CYCLONE_SADDLE.bars.ahead };
	g.box([0, 0.56, -0.02], [0.13, 0.2, 0.5], c);
	g.box([0, 0.72, -0.55], [0.12, 0.05, 0.45], c);
	g.box([0, 0.66, 0.8], [0.1, 0.26, 0.05], c);
	g.box([0, 0.99, 0.58], [0.15, 0.21, 0.09], c);
	g.box([0, 0.86, 0.44], [0.05, 0.05, 0.3], c);
	g.box([0, bars.y, bars.z], [0.25, 0.02, 0.025], c);
	return g;
}

/** A wheel's sides, and half its width (m). */
const SIDES = 14;
const HALF = 0.07;

/** One wheel round its own axle, a bar across each face so that its turning shows. */
export function cycloneWheel(): Geometry {
	const g = geometry();
	const { color, wheel } = STAND_IN;
	type P = readonly [number, number, number];
	const rim = (i: number, x: number): P => {
		const a = (i / SIDES) * Math.PI * 2;
		return [x, Math.sin(a) * wheel, Math.cos(a) * wheel];
	};
	for (let i = 0; i < SIDES; i++) {
		g.quad(rim(i, -HALF), rim(i, HALF), rim(i + 1, HALF), rim(i + 1, -HALF), color);
		// Fans, facing out: only the rim is an outline.
		g.tri([HALF, 0, 0], rim(i + 1, HALF), rim(i, HALF), color, [true, false, false]);
		g.tri([-HALF, 0, 0], rim(i, -HALF), rim(i + 1, -HALF), color, [true, false, false]);
	}
	g.box([0, 0, 0], [0.085, wheel * 0.8, 0.04], color);
	return g;
}

/** Where the Cyclone is this frame, and how it stands. */
export interface CyclonePose {
	readonly at: Vec3;
	readonly heading: number;
	/** The front wheel's turn: -1 left .. 1 right. */
	readonly steer: number;
	readonly stance: CarTilt;
}

export interface CycloneView {
	readonly meshes: readonly Mesh[];
	frame(pose: CyclonePose, eye: Vec3): void;
	/** Drawn at all: a spare (#2902) is nowhere until it is called up. */
	show(on: boolean): void;
	/** Whether it is what is left of one that blew (#2902). */
	wreck(burnt: boolean): void;
	dispose(): void;
}

/** Further than this (m) in a frame is no ride but a jump (a new run): the wheels do not turn for it. */
const JUMP = 5;
/** The front wheel's turn at full lock (radians). */
const LOCK = 0.35;

export function createCycloneView(scene: Scene, look: CityLook): CycloneView {
	const mat = material(scene, look, 'Cyclone', undefined, true);
	const root = new TransformNode('Cyclone', scene);
	root.rotationQuaternion = new Quaternion();
	const make = (name: string, g: Geometry, y = 0, z = 0): Mesh => {
		const mesh = new Mesh(name, scene);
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
		mesh.parent = root;
		mesh.position.set(0, y, z);
		return mesh;
	};
	const { wheel, axle } = STAND_IN;
	const front = make('Cyclone front wheel', cycloneWheel(), wheel, axle);
	const rear = make('Cyclone rear wheel', cycloneWheel(), wheel, -axle);
	const meshes = [make('Cyclone body', cycloneBody()), front, rear];
	castShadow(scene, meshes);
	const eyeAt = new Vector3();
	let last: Vec3 | null = null;
	let burnt = false;
	return {
		meshes,
		show(on) {
			root.setEnabled(on);
		},
		wreck(on) {
			if (on === burnt) return;
			burnt = on;
			const [r, g, b] = on ? STAND_IN.burnt : STAND_IN.color;
			for (const m of meshes) {
				const n = m.getTotalVertices();
				m.setVerticesData('color', Array.from({ length: n }, () => [r, g, b, 1]).flat());
			}
		},
		frame({ at, heading, steer, stance }, eye) {
			const { pitch, roll, lift } = stance;
			// As kitFrame instanceMatrix turns a car: rolled, then pitched, then to its heading.
			const q = multiply(
				{ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) },
				multiply(
					{ x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) },
					{ x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) }
				)
			);
			root.position.set(at.x, at.y + lift, at.z);
			root.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			const run = last
				? (at.x - last.x) * Math.sin(heading) + (at.z - last.z) * Math.cos(heading)
				: 0;
			last = { x: at.x, y: at.y, z: at.z };
			if (Math.abs(run) < JUMP) {
				rear.rotation.x = (rear.rotation.x + run / wheel) % (Math.PI * 2);
				front.rotation.x = rear.rotation.x;
			}
			front.rotation.y = steer * LOCK;
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
		},
		dispose() {
			for (const m of meshes) m.dispose();
			root.dispose();
			mat.dispose();
		}
	};
}
