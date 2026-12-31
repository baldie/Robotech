// The armour's exhaust pipes on the bike (#4276), on the three models as the game loads them.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARMOUR } from '../../core/drive/armour';
import { createCycloneModel, CYCLONE_URLS, loadCyclone, type CycloneModel } from './cycloneModel';
import { PIPE_JOINTS, PIPE_TAIL, pickNewPipes, SLIM_PIPES } from './cyclonePipes';
import { STANDING } from './cycloneStance';
import { createCycloneSwapModel, type CycloneSwapModel } from './cycloneSwapModel';
import { loadRand, RAND_URL } from './randModel';
import { RIDE_LOOK } from './rideLook';
import { LEVEL_ROAD, SEATED, type RidePose } from './ridePose';

/** One frame of the change at 60 a second. */
const FRAME = 1000 / 60 / ARMOUR.changeMs;
const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;

/** The three models over again: whose pipes are drawn is settled once for each file. */
async function dressed(scene: Scene, newPipes?: boolean) {
	await loadInBabylon(`public${CYCLONE_URLS.rider}`);
	const files = await loadCyclone(scene, {
		cyclone: data(CYCLONE_URLS.cyclone),
		rider: data(CYCLONE_URLS.rider)
	});
	const bare = createCycloneModel(scene, files);
	const armour = await loadRand(scene, data(RAND_URL));
	return { bare, model: createCycloneSwapModel(scene, bare, armour, newPipes) };
}
const shellOf = (model: CycloneModel) => model.meshes.find((m) => m.name.endsWith('shell'))!;
const jointNames = (mesh: AbstractMesh) => {
	const names: string[] = [];
	for (const b of mesh.skeleton!.bones) names[b.getIndex()] = b.getTransformNode()?.name ?? b.name;
	return names;
};
/** How many faces of each joint's a mesh draws. */
function drawn(mesh: AbstractMesh): Map<string, number> {
	const count = new Map<string, number>();
	if (!mesh.isEnabled(false)) return count;
	const { indexStart, indexCount } = mesh.subMeshes[0]!;
	const names = jointNames(mesh);
	const by = mesh.getVerticesData('matricesIndices')!;
	const indices = mesh.getIndices()!;
	for (let i = indexStart; i < indexStart + indexCount; i += 3) {
		const name = names[by[indices[i]! * 4]!]!;
		count.set(name, (count.get(name) ?? 0) + 1);
	}
	return count;
}
/** Every corner a joint of `mesh`'s holds, in the world. */
function corners(scene: Scene, mesh: AbstractMesh, is: (joint: string) => boolean): Vector3[] {
	for (const n of scene.transformNodes) n.computeWorldMatrix(true);
	const names = jointNames(mesh);
	mesh.skeleton!.prepare(true);
	const at = mesh.getPositionData(true)!;
	const by = mesh.getVerticesData('matricesIndices')!;
	const world = mesh.computeWorldMatrix(true);
	const out: Vector3[] = [];
	for (let v = 0; v < at.length / 3; v++)
		if (is(names[by[v * 4]!]!))
			out.push(Vector3.TransformCoordinates(Vector3.FromArray(at, v * 3), world));
	return out;
}

it('has a kill switch in the link', () => {
	expect(pickNewPipes('')).toBe(true);
	expect(pickNewPipes('?pipes=old')).toBe(false);
});

describe('one pair of exhaust pipes (#4276)', () => {
	const scene = new Scene(new NullEngine());
	let bare: CycloneModel;
	let model: CycloneSwapModel;
	const pipes = (side: 'L' | 'R') => corners(scene, shellOf(model), (j) => j === `pipe_${side}`);
	const middle = (all: readonly Vector3[]) =>
		all.reduce((sum, p) => sum.add(p), Vector3.Zero()).scale(1 / all.length);

	beforeAll(async () => {
		({ bare, model } = await dressed(scene));
	});
	afterAll(() => scene.getEngine().dispose());

	const there = Array.from({ length: Math.ceil(1 / FRAME) }, (_, i) => Math.min(1, i * FRAME));
	const ways = {
		there: [...there, 1],
		back: [1, ...[...there].reverse()],
		'turned half way': [...there.slice(0, 25), ...there.slice(0, 24).reverse()]
	};

	it.each(Object.entries(ways))(
		'draws the armour’s two, whole, and never the bike’s own: %s',
		(_, ks) => {
			for (const k of ks) {
				model.change(k);
				const shell = drawn(shellOf(model));
				for (const joint of PIPE_JOINTS)
					expect(shell.get(joint), `${joint} at ${k}`).toBeGreaterThan(500);
				expect(drawn(model.bike[0]!).get(SLIM_PIPES), `slim at ${k}`).toBeUndefined();
			}
			model.stand(STANDING);
			for (const joint of PIPE_JOINTS)
				expect(drawn(shellOf(model)).get(joint)).toBeGreaterThan(500);
			model.change(0);
			expect([...drawn(shellOf(model)).keys()].sort()).toEqual([...PIPE_JOINTS]);
		}
	);

	it.each(Object.entries(ways))('carries them in one move, as big all the way: %s', (_, ks) => {
		let last: Vector3[] | null = null;
		let size = 0;
		for (const k of ks) {
			model.change(k);
			const now = (['L', 'R'] as const).flatMap((side) => {
				const all = pipes(side);
				// Its first corners, its last, and its middle: turned over in one frame, one would jump.
				return [all[0]!, all[all.length - 1]!, middle(all)];
			});
			const across = Vector3.Distance(now[0]!, now[1]!);
			if (last) {
				expect(across).toBeCloseTo(size, 3);
				now.forEach((p, i) =>
					expect(Vector3.Distance(p, last![i]!), `${i} at ${k}`).toBeLessThan(0.2)
				);
			}
			[last, size] = [now, across];
		}
	});

	it('begins on the bike and ends on the back with no jump', () => {
		const all = () => [...pipes('L'), ...pipes('R')];
		const same = (a: readonly Vector3[], b: readonly Vector3[], within: number) =>
			a.forEach((p, i) => expect(Vector3.Distance(p, b[i]!)).toBeLessThan(within));
		model.change(0);
		const ridden = all();
		model.change(1e-4);
		same(all(), ridden, 5e-3);
		model.change(1);
		const on = all();
		model.stand({ ...STANDING, settle: 0 });
		same(all(), on, 2e-3);
		// Straight from its stance to a bike, as a new run has it.
		model.change(0);
		same(all(), ridden, 5e-4);
	});

	it('goes with the tail, however that is bent', () => {
		model.change(0);
		const was = middle(pipes('L'));
		const tail = model.joint(PIPE_TAIL)!;
		const turn = tail.rotationQuaternion!.clone();
		tail.rotationQuaternion = turn.multiply(
			turn.clone().copyFromFloats(Math.sin(0.1), 0, 0, Math.cos(0.1))
		);
		model.mount!();
		expect(Vector3.Distance(middle(pipes('L')), was)).toBeGreaterThan(0.03);
		tail.rotationQuaternion = turn;
		model.mount!();
		expect(Vector3.Distance(middle(pipes('L')), was)).toBeLessThan(1e-5);
	});

	it('meets the tail on both sides, and clears the rear wheel at its highest', () => {
		model.change(0);
		const tail = corners(scene, model.bike[0]!, (j) => j === PIPE_TAIL);
		const wheel = corners(scene, model.bike[0]!, (j) => j === 'Wheel.Rear');
		const half = Math.max(...wheel.map((p) => Math.abs(p.x)));
		const [low, high] = [Math.min, Math.max].map((f) => f(...wheel.map((p) => p.z))) as [
			number,
			number
		];
		const [hub, reach] = [(low + high) / 2, (high - low) / 2];
		const axle = Math.max(...wheel.map((p) => p.y)) - reach + RIDE_LOOK.land.squash[1];
		for (const side of ['L', 'R'] as const) {
			const all = pipes(side);
			const inmost = all.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
			const beside = tail.filter((p) => Math.hypot(p.y - inmost.y, p.z - inmost.z) < 0.12);
			// Its end is inside the tail's skin, and short of its middle.
			expect(Math.abs(inmost.x)).toBeLessThan(Math.max(...beside.map((p) => Math.abs(p.x))));
			expect(Math.abs(inmost.x)).toBeGreaterThan(0.01);
			for (const p of all)
				expect(
					Math.abs(p.x) > half + 0.005 || Math.hypot(p.y - axle, p.z - hub) > reach + 0.005,
					`${p.toString()}`
				).toBe(true);
		}
	});

	const poses: Readonly<Record<string, Partial<RidePose>>> = {
		seated: {},
		tucked: { tuck: 1 },
		braking: { sit: 1 },
		'hung off the right': { hang: 1 },
		'hung off the left': { hang: -1 },
		'a boot down': { foot: 1 },
		'up on the pegs': { rise: 1 },
		'landing hard': { fold: 1, squash: RIDE_LOOK.land.squash[1] }
	};
	it.each(Object.entries(poses))('touches nothing of the rider: %s', (_, pose) => {
		model.change(0);
		model.ride({ ...SEATED, ...pose }, LEVEL_ROAD);
		const rider = corners(scene, bare.rider[0]!, () => true);
		for (const side of ['L', 'R'] as const) {
			const all = pipes(side);
			const at = middle(all);
			const near = rider.filter((p) => Vector3.Distance(p, at) < 0.45);
			let least = Infinity;
			for (const p of near) for (const q of all) least = Math.min(least, Vector3.Distance(p, q));
			expect(least, side).toBeGreaterThan(0.012);
		}
		model.ride(null, LEVEL_ROAD);
	});
});

it('with the switch off, draws the bike’s own slim pipes till the armour’s engines lock on', async () => {
	const scene = new Scene(new NullEngine());
	const { model } = await dressed(scene, false);
	for (const k of [0, 0.5, 0.8]) {
		model.change(k);
		expect(drawn(model.bike[0]!).get(SLIM_PIPES)).toBeGreaterThan(500);
		for (const joint of PIPE_JOINTS) expect(drawn(shellOf(model)).get(joint)).toBeUndefined();
	}
	model.change(0.84);
	expect(drawn(model.bike[0]!).get(SLIM_PIPES)).toBeUndefined();
	for (const joint of PIPE_JOINTS) expect(drawn(shellOf(model)).get(joint)).toBeGreaterThan(500);
	scene.getEngine().dispose();
});
