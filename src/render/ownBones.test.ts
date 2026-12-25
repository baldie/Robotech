// Each foe is drawn on its own legs (#3019). The pods share one paint
// (foeCel.ts), and a draw that follows another in the same paint once kept the
// bones of the one before: a pod stood at its full height on the folded legs of
// a pod squatting elsewhere (its feet up off the street under a body that had
// not come down), and the squatting one sank through the street on straight
// legs. The poses were right, each on its own; only what the GPU was handed was
// not. So this reads what each draw was handed: the bones last uploaded when it
// drew, with its own place in the world.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Effect } from '@babylonjs/core/Materials/effect';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createPodPose,
	legOf,
	podPose,
	POD_WALK,
	type LegMien,
	type PodRig
} from '../core/foes/podGait';
import { MIEN } from '../core/foes/mien';
import { FOE_LOOKS, GAIT, type FoeModelId } from '../core/foes/pods';
import { cityLayout } from '../core/city/layout';
import { addFoeCaster, setPlayerFocus } from './casters';
import { CITY_LOOK } from './city/looks';
import { createShadowRig } from './city/shadowRig';
import { foeCelMaterial, inkFoeMeshes } from './foeCel';
import { rigPod, type PodRigView } from './podRig';

let engine: NullEngine;
let scene: Scene;
/** Each mesh's bones as its last draw had them, by the material it drew in and its name. */
let drawn: Map<string, Float32Array>;
const PAINT = 'Foe cel';
const SHADOW = 'City shadow pilot';
/** The bones last handed to the GPU. */
let handed: Float32Array | null;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	drawn = new Map();
	new FreeCamera('eye', new Vector3(50, 10, -400), scene);
	// A NullEngine loads no texture: the paint's white map counts as in.
	vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
	handed = null;
	vi.spyOn(Effect.prototype, 'setMatrices').mockImplementation(function (this: Effect, name, m) {
		if (name === 'mBones') handed = Float32Array.from(m as Float32Array);
		return this;
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

/** Every kind drawn on legs of its own. */
const LEGGED = (Object.keys(FOE_LOOKS) as FoeModelId[]).filter((id) => FOE_LOOKS[id].rig);

interface Stood {
	readonly name: string;
	readonly rig: PodRig;
	readonly node: TransformNode;
	readonly view: PodRigView;
	readonly model: FoeModelId;
}

/** A foe of `model` at `x`, a triangle for a body, in the paint every pod wears. */
function stood(model: FoeModelId, x: number): Stood {
	const rig = FOE_LOOKS[model].rig!;
	const name = `${model} at ${x}`;
	const node = new TransformNode(`${name} node`, scene);
	node.position.x = x;
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = [0, 0, 0, 2, 12, 0, -2, 12, 0];
	data.indices = [0, 1, 2];
	data.normals = [0, 0, -1, 0, 0, -1, 0, 0, -1];
	data.uvs = [0, 0, 1, 0, 0, 1];
	data.colors = new Array<number>(12).fill(1);
	data.applyToMesh(mesh, false);
	mesh.parent = node;
	mesh.onAfterRenderObservable.add(() => {
		if (handed) drawn.set(`${scene.getCachedMaterial()!.name}: ${name}`, handed);
	});
	inkFoeMeshes([mesh]);
	mesh.material = foeCelMaterial(scene);
	return { name, rig, node, view: rigPod(scene, node, [mesh], rig), model };
}

/** Poses `foe` stood still, its body `crouch` m down, as render/mission `carry` does. */
function pose(foe: Stood, crouch: number) {
	const mien: LegMien = { crouch, prod: 0, limp: null };
	const walk = FOE_LOOKS[foe.model].walk ?? POD_WALK;
	const p = podPose(foe.rig, walk, true, 0, 0, GAIT.stride, createPodPose(), mien);
	foe.node.position.y = p.lift;
	foe.view.pose(p);
}

/** Where `foe` was drawn, in `material`: its body's drop, and each ankle's height and place fore and aft. */
function seen(foe: Stood, material = PAINT) {
	const bones = drawn.get(`${material}: ${foe.name}`)!;
	const world = foe.node.computeWorldMatrix(true);
	const at = (bone: number, y: number, z: number) => {
		const p = Vector3.TransformCoordinates(
			new Vector3(0, y, z),
			Matrix.FromArray(bones, bone * 16)
		);
		return Vector3.TransformCoordinates(p, world);
	};
	const ankles = ([0, 1] as const).map((side) => {
		const { y, z } = legOf(foe.rig, side).ankle;
		const p = at(side * 3 + 3, y, z);
		return { y: p.y, z: p.z };
	});
	return { body: at(0, 0, 0).y, ankles };
}

describe('each foe is drawn on its own legs, whoever was drawn before it (#3019)', () => {
	it('covers every kind with legs', () => {
		expect(LEGGED).toEqual(
			expect.arrayContaining(['regult', 'glaug', 'torrak', 'battlesuit', 'miriya'])
		);
	});

	for (const model of LEGGED)
		it(`${model}: its feet stay planted as it squats and stands, one of each other kind stood by`, async () => {
			const foe = stood(model, 0);
			const others = LEGGED.map((id, k) => stood(id, 20 * (k + 1)));
			await scene.whenReadyAsync();
			const all = [foe, ...others];
			for (const f of all) pose(f, 0);
			scene.render();
			const rest = all.map((f) => seen(f));
			const deep = MIEN.peek.crouch;
			// Down, held and up again.
			for (const crouch of [0.5, deep / 2, deep, deep, deep / 2, 0.5, 0]) {
				pose(foe, crouch);
				scene.render();
				all.forEach((f, i) => {
					const now = seen(f);
					const down = f === foe ? crouch : 0;
					expect(now.body, `${f.name}'s body, ${crouch} m down`).toBeCloseTo(
						rest[i]!.body - down,
						3
					);
					now.ankles.forEach((a, side) => {
						const was = rest[i]!.ankles[side]!;
						expect(Math.abs(a.y - was.y), `${f.name}'s foot up, ${crouch} m down`).toBeLessThan(
							0.05
						);
						expect(Math.abs(a.z - was.z), `${f.name}'s foot along, ${crouch} m down`).toBeLessThan(
							0.05
						);
					});
				});
			}
		});

	it('and so is its shadow: each casts on its own legs', async () => {
		// NullEngine calls itself WebGL 1, which gets no shadow maps.
		Object.defineProperty(engine, 'version', { get: () => 2 });
		const rig = createShadowRig(scene, cityLayout(5), { lowPower: false, look: CITY_LOOK });
		setPlayerFocus(scene, { x: 20, y: 0, z: 0 });
		const foes = LEGGED.map((id, k) => stood(id, 10 * k));
		for (const f of foes) addFoeCaster(scene, f.node.getChildMeshes());
		await scene.whenReadyAsync();
		for (const f of foes) pose(f, 0);
		for (let k = 0; k < 4; k++) scene.render();
		const rest = foes.map((f) => seen(f, SHADOW));
		for (const down of foes) {
			for (const f of foes) pose(f, f === down ? MIEN.peek.crouch : 0);
			// The far cascades take turns: a few frames, and every map has the new pose.
			for (let k = 0; k < 4; k++) scene.render();
			foes.forEach((f, i) => {
				const now = seen(f, SHADOW);
				now.ankles.forEach((a, side) => {
					const off = Math.abs(a.y - rest[i]!.ankles[side]!.y);
					expect(off, `${f.name}'s foot, ${down.name} down`).toBeLessThan(0.05);
				});
			});
		}
		rig.dispose();
	});
});
