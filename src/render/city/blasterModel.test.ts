// The Gallant (#3245) in the hand, from the files the game loads.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { GALLANT_MUZZLE, GALLANT_URL, loadGallant, type GunFile } from './blasterModel';
import { CITY_LOOK } from './looks';
import { createPilotView, type PilotPose, type PilotView } from './pilotView';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => {
	const real = await original<typeof import('@babylonjs/core/Loading/sceneLoader')>();
	return {
		...real,
		LoadAssetContainerAsync: (url: string, scene: Scene, options: object) =>
			real.LoadAssetContainerAsync(
				`data:;base64,${readFileSync(`public${url}`).toString('base64')}`,
				scene,
				{ ...options, pluginExtension: '.glb' }
			)
	};
});

let scene: Scene;
let gun: GunFile;
let view: PilotView;
beforeAll(async () => {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(`public${GALLANT_URL}`);
	scene = new Scene(new NullEngine());
	new FreeCamera('eye', new Vector3(0, 2, -5), scene);
	gun = await loadGallant(scene);
	view = createPilotView(scene, CITY_LOOK, 'cvr3');
	await view.ready;
	// Asked for the first time it is held.
	held('R');
	await vi.waitFor(() => expect(drawn('Pilot blaster R')).toBeDefined());
});
afterAll(() => {
	view.dispose();
	scene.getEngine().dispose();
});

/** Every corner of the gun in its own frame. */
const corners = () =>
	gun.prims.flatMap(({ positions: p }) =>
		Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!])
	);
const held = (side: 'L' | 'R', more: Partial<PilotPose> = {}) =>
	view.show({ x: 0, y: 0, z: 0, facing: 0, stride: 0, gait: 0, blaster: side, aim: 1, ...more });
const drawn = (name: string) => scene.meshes.find((m) => m.name === name)!;

/** `mesh`'s corners in the bind pose, where the hand and what it holds are one still thing. */
function points(mesh: AbstractMesh): Vector3[] {
	const at = mesh.getVerticesData('position')!;
	return Array.from({ length: at.length / 3 }, (_, v) => Vector3.FromArray(at, v * 3));
}

describe('the Gallant (#3245)', () => {
	it('is 28 cm long, its muzzle at the front of it, and one small part of it lit', () => {
		const all = corners();
		const z = all.map((p) => p[2]!);
		expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(0.28, 3);
		const front = all.filter((p) => p[2]! > Math.max(...z) - 0.004);
		for (const axis of [0, 1, 2]) {
			const own = front.map((p) => p[axis]!);
			expect((Math.min(...own) + Math.max(...own)) / 2).toBeCloseTo(GALLANT_MUZZLE[axis]!, 2);
		}
		const lit = gun.prims.filter((p) => p.lit);
		expect(lit).toHaveLength(1);
		expect(lit[0]!.indices.length).toBeLessThan(60);
	});

	it.each(['L', 'R'] as const)('is one draw in the %s hand, smooth, its lamp a light', (side) => {
		held(side);
		const mesh = drawn(`Pilot blaster ${side}`);
		expect(mesh.isEnabled()).toBe(true);
		expect(mesh.subMeshes).toHaveLength(1);
		expect(scene.meshes.filter((m) => /blaster/.test(m.name) && m.isEnabled())).toEqual([mesh]);
		const alpha = mesh.getVerticesData('color')!.filter((_, i) => i % 4 === 3);
		const lamp = gun.prims.find((p) => p.lit)!.indices.length;
		expect(alpha.filter((a) => a === 0)).toHaveLength(lamp);
		const n = mesh.getVerticesData('normal')!;
		let bent = 0;
		for (let i = 0; i < n.length; i += 9) if (n[i] !== n[i + 3] || n[i] !== n[i + 6]) bent++;
		expect(bent).toBeGreaterThan(200);
	});

	it.each(['L', 'R'] as const)(
		'points along the look from the %s hand, its muzzle ahead',
		(side) => {
			const s = side === 'R' ? 1 : -1;
			for (const pitch of [-0.5, 0, 0.5]) {
				held(side, { aimPitch: pitch });
				const mesh = drawn(`Pilot blaster ${side}`);
				mesh.skeleton!.prepare(true);
				const at = mesh.getPositionData(true)!;
				const world = mesh.computeWorldMatrix(true);
				const look = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
				const muzzle = view.muzzle()!;
				const m = new Vector3(muzzle.x, muzzle.y, muzzle.z);
				let furthest = -Infinity;
				for (let i = 0; i < at.length; i += 3)
					furthest = Math.max(
						furthest,
						Vector3.TransformCoordinates(Vector3.FromArray(at, i), world).dot(look)
					);
				// Nothing of the gun is further along the look than its muzzle.
				expect(furthest).toBeCloseTo(m.dot(look), 2);
				expect(muzzle.x * s).toBeGreaterThan(0.1);
				expect(muzzle.z).toBeGreaterThan(0.4);
			}
			view.show({ x: 0, y: 0, z: 0, facing: 0, stride: 0, gait: 0 });
			expect(view.muzzle()).toBeNull();
		}
	);

	it.each(['L', 'R'] as const)('has its bar in the %s fist, and its front half clear', (side) => {
		held(side);
		const out = side === 'R' ? -1 : 1;
		const body = drawn('Pilot body');
		const hand = body.skeleton!.bones.find((b) => b.name === `hand_${side}`)!;
		const inHand = (mesh: AbstractMesh) =>
			points(mesh).map((p) => Vector3.TransformCoordinates(p, hand.getAbsoluteInverseBindMatrix()));
		const by = body.getVerticesData('matricesIndices')!;
		const fist = inHand(body).filter((p, v) => by[v * 4] === hand.getIndex() && p.x * out > 0.03);
		const span = (all: Vector3[], along: (p: Vector3) => number) => {
			const at = all.map(along);
			return { lo: Math.min(...at), hi: Math.max(...at) };
		};
		const reach = span(fist, (p) => p.x * out);
		const palm = span(fist, (p) => p.y);
		const gunAt = inHand(drawn(`Pilot blaster ${side}`));
		// The bar is the frame's back, level with the fist's middle.
		const bar = gunAt.filter((p) => Math.abs(p.z) < 0.03 && p.x * out < reach.lo + 0.05);
		expect(bar.length).toBeGreaterThan(20);
		for (const p of bar) {
			expect(p.y).toBeGreaterThan(palm.lo);
			expect(p.y).toBeLessThan(palm.hi);
			expect(p.x * out).toBeGreaterThan(reach.lo);
		}
		expect(span(gunAt, (p) => p.x * out).hi - reach.hi).toBeGreaterThan(0.14);
	});
});

it('is made with the Earth pilot, out of sight, before it is ever held (#4469)', async () => {
	const fresh = new Scene(new NullEngine());
	const pilot = createPilotView(fresh, CITY_LOOK, 'cvr3');
	await pilot.ready;
	const blasters = () => fresh.meshes.filter((m) => /^Pilot blaster/.test(m.name));
	await vi.waitFor(() => expect(blasters()).toHaveLength(1));
	expect(blasters()[0]!.name).toBe('Pilot blaster R');
	expect(blasters()[0]!.isEnabled()).toBe(false);
	// Held, it is the same one: nothing is made in that frame.
	const made = [fresh.meshes.length, fresh.materials.length];
	pilot.show({ x: 0, y: 0, z: 0, facing: 0, stride: 0, gait: 0, blaster: 'R', aim: 1 });
	expect([fresh.meshes.length, fresh.materials.length]).toEqual(made);
	expect(blasters()[0]!.isEnabled()).toBe(true);
	pilot.dispose();
	fresh.getEngine().dispose();
});
