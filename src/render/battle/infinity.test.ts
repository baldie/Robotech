// The battle sits at infinity (#1086): a camera that moves without turning
// must leave every layer of it where it was on screen. The flat layers and the
// sky ride their world matrices (scene.test.ts checks those frame by frame in
// every camera mode); the 3D hulls also go through hulls.ts VERTEX_END, which
// no NullEngine runs. So this mirrors that shader in float32, one rounding per
// operation as the GPU does it, on the real fleet, camera and matrices.
// Vertical moves and the camera's bob and shake are paths here too (#1234).
import { Camera } from '@babylonjs/core/Cameras/camera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HULLS } from './fleet';
import { buildFleet, FleetPlugin, fleetEye, fleetLens, LOD_NAMES, prepareTemplates } from './hulls';
import { HULL_FAR, HULL_NEAR } from './index';
import { generateBattle, LOOKS } from './plan';

/** The game's camera (scene.ts ChaseCamera): an eye, the point it looks at, an up. */
class LookCamera extends Camera {
	readonly aim = Vector3.Zero();
	private readonly view = Matrix.Identity();
	override _getViewMatrix(): Matrix {
		Matrix.LookAtLHToRef(this.position, this.aim, this.upVector, this.view);
		return this.view;
	}
}

type V4 = [number, number, number, number];
const f = Math.fround;

/** GLSL `m * v` for a matrix uploaded from Babylon's array, rounded to float32 per operation. */
function mul(m: Float32Array | readonly number[], v: V4): V4 {
	const out: V4 = [0, 0, 0, 0];
	for (let i = 0; i < 4; i++) {
		let acc = 0;
		for (let j = 0; j < 4; j++) acc = f(acc + f(m[j * 4 + i]! * v[j]!));
		out[i] = acc;
	}
	return out;
}

/** The slice remap both shaders share: the eye-relative point slid along its ray into [z..w]. */
function slide(rel: [number, number, number], slice: readonly number[]): [number, number, number] {
	const r = Math.max(
		f(Math.sqrt(f(f(f(rel[0] * rel[0]) + f(rel[1] * rel[1])) + f(rel[2] * rel[2])))),
		1e-3
	);
	const k = Math.min(
		Math.max(f(f(r - slice[0]!) / Math.max(f(slice[1]! - slice[0]!), 1e-3)), 0),
		1
	);
	const to = f(slice[2]! + f(f(slice[3]! - slice[2]!) * k));
	const s = f(to / r);
	return [f(rel[0] * s), f(rel[1] * s), f(rel[2] * s)];
}

interface Frame {
	readonly world: Float32Array;
	readonly viewProjection: Float32Array;
	readonly eye: [number, number, number];
	readonly lens: V4;
	readonly offset: [number, number, number];
	readonly slice: readonly number[];
}

/** hulls.ts VERTEX_END as shipped (#1086): the ship about the eye, the eye never in it. */
function shipped(p: [number, number, number], fr: Frame): V4 {
	const d = mul(fr.world, [p[0], p[1], p[2], 0]);
	const rel = slide(
		[f(d[0] + fr.offset[0]), f(d[1] + fr.offset[1]), f(d[2] + fr.offset[2])],
		fr.slice
	);
	const c = mul(fr.viewProjection, [rel[0], rel[1], rel[2], 0]);
	return [f(c[0] + fr.lens[0]), f(c[1] + fr.lens[1]), f(c[2] + fr.lens[2]), f(c[3] + fr.lens[3])];
}

/** The shader before #1086: world position, minus the eye, slid, plus the eye, through viewProjection. */
function before(p: [number, number, number], fr: Frame): V4 {
	const w = mul(fr.world, [p[0], p[1], p[2], 1]);
	const rel = slide([f(w[0] - fr.eye[0]), f(w[1] - fr.eye[1]), f(w[2] - fr.eye[2])], fr.slice);
	return mul(fr.viewProjection, [
		f(fr.eye[0] + rel[0]),
		f(fr.eye[1] + rel[1]),
		f(fr.eye[2] + rel[2]),
		1
	]);
}

let engine: NullEngine;
let scene: Scene;
let camera: LookCamera;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	camera = new LookCamera('eye', Vector3.Zero(), scene);
	camera.minZ = 2.5;
	camera.maxZ = 30000;
	camera.fov = 0.9;
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

function fleet(): Mesh[] {
	const root = new Mesh('__root__', scene);
	const material = new PBRMaterial('flagship hull', scene);
	for (const name of LOD_NAMES) {
		const box = CreateBox(name, { width: 4024, height: 700, depth: 570 }, scene);
		box.parent = root;
		box.material = material;
	}
	const templates = prepareTemplates(scene.meshes.slice())!;
	return buildFleet(generateBattle(LOOKS.d), templates, {
		look: HULLS.a,
		lowPower: false,
		near: HULL_NEAR,
		far: HULL_FAR,
		hazeColor: [0.06, 0.09, 0.13],
		hazeMax: 0.4
	});
}

/** Places the eye, looking along `look`, renders, and reads what one hull's draw binds. */
function frame(ship: Mesh, eye: Vector3, look: Vector3, up: Vector3): Frame {
	camera.position.copyFrom(eye);
	camera.aim.copyFrom(eye.add(look));
	camera.upVector.copyFrom(up);
	camera.getViewMatrix(true);
	scene.render();
	const g = camera.globalPosition;
	const plugin = ship.material!.pluginManager!.getPlugin<FleetPlugin>('FleetSlice')!;
	return {
		world: Float32Array.from(ship.getWorldMatrix().m),
		viewProjection: Float32Array.from(scene.getTransformMatrix().m),
		eye: [f(g.x), f(g.y), f(g.z)],
		lens: fleetLens(scene.getProjectionMatrix()).map(f) as V4,
		offset: fleetEye(ship).map(f) as [number, number, number],
		slice: plugin.slice.map(f)
	};
}

function corners(ship: Mesh): [number, number, number][] {
	const data = ship.getVerticesData(VertexBuffer.PositionKind)!;
	const out: [number, number, number][] = [];
	for (let i = 0; i < data.length; i += 3) out.push([data[i]!, data[i + 1]!, data[i + 2]!]);
	return out;
}

/** Eyes a camera passes through without turning: one jump in a frame, and many small steps. */
const PATHS: Record<string, Vector3[]> = {
	'chase, one frame': [new Vector3(0, 8, -32), new Vector3(1830, -412, 6517)],
	'cockpit, many frames': Array.from({ length: 40 }, (_, i) => new Vector3(3 * i, 1, 2 + 7 * i)),
	'on foot, many frames': Array.from({ length: 40 }, (_, i) => new Vector3(-2400 + i, 2, 900 - i)),
	'a capture pose far out': [new Vector3(12000, -300, 40000), new Vector3(12096, -300, 40128)],
	// Straight up and down (#1234): a climb in one frame, and many frames of one.
	'a climb, one frame': [new Vector3(0, 1.7, 0), new Vector3(0, 2400, 0)],
	'a dive, many frames': Array.from({ length: 40 }, (_, i) => new Vector3(50, 300 - 6.5 * i, -20)),
	// The camera's own bob and shake (#1234): the eye up and down a few
	// centimetres a frame, on foot (a step's bob) and in a Battloid's stride.
	'on foot, bobbing': Array.from(
		{ length: 40 },
		(_, i) => new Vector3(i * 0.05, 1.7 + 0.04 * Math.sin(i * 0.9), 3 + i * 0.05)
	),
	'battloid stride, bobbing': Array.from(
		{ length: 40 },
		(_, i) => new Vector3(-600, 6 + 0.15 * Math.abs(Math.sin(i * 0.4)), 200 + i * 0.3)
	),
	'a shake, many frames': Array.from(
		{ length: 40 },
		(_, i) => new Vector3(0.08 * Math.sin(i * 2.3), 16 + 0.12 * Math.sin(i * 3.1), 0)
	)
};
const LOOKS_AT: [Vector3, Vector3][] = [
	[new Vector3(1, 0.25, 0.5), new Vector3(0, 1, 0)],
	[new Vector3(-0.5, 0.1, 1), new Vector3(0.2, 1, 0)],
	[new Vector3(0.3, -0.6, 0.7), new Vector3(0, 1, 0)]
];

describe('the 3D hulls at infinity (#1086)', () => {
	it('puts every hull vertex on the same clip position, to the bit, wherever the eye moves without turning', () => {
		const ships = fleet();
		expect(ships.length).toBeGreaterThan(0);
		for (const [path, eyes] of Object.entries(PATHS)) {
			for (const [look, up] of LOOKS_AT) {
				for (const ship of ships) {
					const points = corners(ship);
					const first = frame(ship, eyes[0]!, look, up);
					const expected = points.map((p) => shipped(p, first));
					for (const eye of eyes.slice(1)) {
						const now = frame(ship, eye, look, up);
						expect(
							points.map((p) => shipped(p, now)),
							`${path}, ${ship.name}`
						).toEqual(expected);
					}
				}
			}
		}
	});

	it('draws the same picture the eye-relative shader did, only without its rounding', () => {
		const ships = fleet();
		const [look, up] = LOOKS_AT[0]!;
		for (const ship of ships) {
			const fr = frame(ship, new Vector3(0, 8, -32), look, up);
			for (const p of corners(ship)) {
				const a = shipped(p, fr),
					b = before(p, fr);
				expect(a[0] / a[3]).toBeCloseTo(b[0] / b[3], 4);
				expect(a[1] / a[3]).toBeCloseTo(b[1] / b[3], 4);
				expect(a[2] / a[3]).toBeCloseTo(b[2] / b[3], 4);
			}
		}
	});

	it('was the cause: the old shader moved hull vertices with the eye alone', () => {
		// Kept as the evidence (#1086): the same eye path changes the old
		// shader's output, depth included, where the shipped one holds still.
		const ships = fleet();
		const [look, up] = LOOKS_AT[0]!;
		let moved = 0;
		for (const ship of ships) {
			const points = corners(ship);
			const a = frame(ship, new Vector3(0, 8, -32), look, up);
			const was = points.map((p) => before(p, a));
			const b = frame(ship, new Vector3(1830, -412, 6517), look, up);
			moved += points.filter((p, i) => before(p, b).some((v, k) => v !== was[i]![k])).length;
		}
		expect(moved).toBeGreaterThan(0);
	});
});
