// The Cyclone in the town changing into the new armour (#3428): as its view draws it, going
// along, off the ground, turned round half way and burnt out.
import { rideIn } from './rideLook';
import { SEATED } from './ridePose';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARMOUR, createArmour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { carCaster } from '../casters';
import { auditShadows } from '../shadowPolicy';
import { fallingPose } from './armourFall';
import { createArmourLook } from './cycloneArmour';
import { PACK_JET } from './cycloneJet';
import { STANDING } from './cycloneStance';
import { CYCLONE_URLS, loadCyclone, type CycloneModels } from './cycloneModel';
import {
	createCycloneView,
	settledAt,
	WRECK,
	type CyclonePose,
	type CycloneView
} from './cycloneView';
import { CITY_LOOK } from './looks';
import { loadRand, RAND_URL } from './randModel';

const EYE = { x: 0, y: 2, z: -6 };
const LEVEL = { pitch: 0, roll: 0, lift: 0 };
const TICK = 1000 / 60;
const STEP = TICK / ARMOUR.changeMs;

describe('the new armour in the town (#3428)', () => {
	const scene = new Scene(new NullEngine());
	const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;
	let files: CycloneModels;
	let view: CycloneView;
	let clock = 0;
	const root = () => scene.transformNodes.find((n) => n.name === 'Cyclone' && !n.parent)!;
	const nodes = (name: string) =>
		root().getChildTransformNodes(false, (n) => n.name === name) as TransformNode[];
	/** The rider's joint and the armour's have one name: the rider's hangs on their own seat. */
	const joint = (name: string, whose: 'rider' | 'armour') =>
		nodes(name).find((n) => {
			let over: TransformNode | null = n;
			while (over && over.name !== 'Cyclone rider' && over.name !== 'Rand')
				over = over.parent as TransformNode | null;
			return over?.name === (whose === 'rider' ? 'Cyclone rider' : 'Rand');
		})!;
	const at = (n: TransformNode) => {
		for (const all of scene.transformNodes) all.computeWorldMatrix(true);
		return n.getAbsolutePosition().clone();
	};
	const pose = (more: Partial<CyclonePose> = {}) => {
		clock += TICK;
		view.frame(
			{
				...{ at: { x: 0, y: 0, z: 0 }, heading: 0, steer: 0, stance: LEVEL, ridden: true },
				...more
			},
			EYE,
			clock
		);
	};
	/** Whether more is drawn of the armour than the exhaust pipes the bike wears (#4276). */
	const armoured = () =>
		mesh('shell').isEnabled() && mesh('shell').subMeshes[0]!.indexCount / 3 > 1500;
	const mesh = (end: string) => view.meshes().find((m) => m.name.endsWith(end))!;

	beforeAll(async () => {
		await loadInBabylon(`public${CYCLONE_URLS.rider}`);
		files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
	});
	afterAll(() => scene.getEngine().dispose());
	beforeEach(async () => {
		view?.dispose();
		const armour = loadRand(scene, data(RAND_URL));
		view = createCycloneView(scene, CITY_LOOK, Promise.resolve(files), armour);
		await armour;
		await new Promise((done) => setTimeout(done));
		pose();
	});

	it('is a motorcycle as it was, and casts whole in either form', () => {
		expect(mesh('Cyclone mesh').isEnabled()).toBe(true);
		expect(armoured()).toBe(false);
		expect(auditShadows(scene)).toEqual([]);
		expect(carCaster(scene)!.meshes).toContain(mesh('shell'));
	});

	it.each([
		['stood still', { v: 0, heading: 0 }],
		['at speed, into a skid (#3372)', { v: 25, heading: 0.7 }],
		['thrown off a wheelie (#3378)', { v: 18, heading: -1, wheelie: 0.6, vy: 9 }]
	] as const)('%s, keeps the hips over one spot of the machine, there and back', (_, how) => {
		const { v, heading } = how;
		const [wheelie, vy] = 'vy' in how ? [how.wheelie, how.vy] : [0, 0];
		const look = createArmourLook();
		const place = { x: 0, y: 0, z: 0 };
		let last: Vector3 | null = null;
		let t = 0;
		const frame = (k: number, up: boolean) => {
			place.x += (Math.sin(heading) * v * TICK) / 1000;
			place.z += (Math.cos(heading) * v * TICK) / 1000;
			place.y = Math.max(0, vy * t - 15 * t * t);
			t += TICK / 1000;
			const armour = look(
				{ heading, vx: 0, vy: 0, vz: 0, armour: { ...createArmour(), k, up } } as unknown as Drive,
				{ pitch: 0, stride: 0, gait: 0 },
				clock
			);
			pose({ at: { ...place }, heading, stance: { ...LEVEL, wheelie: wheelie * (1 - k) }, armour });
			// In the machine's own frame, whichever body is drawn there.
			root().computeWorldMatrix(true);
			const own = root().getWorldMatrix().clone().invert();
			const hips = Vector3.TransformCoordinates(at(joint('hips', k > 0 ? 'armour' : 'rider')), own);
			if (last) expect(Math.hypot(hips.x - last.x, hips.z - last.z), `at ${k}`).toBeLessThan(0.002);
			last = hips;
		};
		for (let k = STEP; k < 1; k += STEP) frame(k, true);
		frame(1, true);
		for (let k = 1 - STEP; k > 0; k -= STEP) frame(k, false);
	});

	it('turned round half way, is where it was at each moment, and rides on', () => {
		const wheel = nodes('Wheel.Front')[0]!;
		const change = (k: number) => {
			pose({ armour: { k, stance: null } });
			return at(wheel);
		};
		const on = Array.from({ length: 22 }, (_, i) => change(i * STEP));
		for (let i = 20; i >= 0; i--)
			expect(Vector3.Distance(change(i * STEP), on[i]!)).toBeLessThan(1e-4);
		pose();
		expect(mesh('Cyclone mesh').isEnabled()).toBe(true);
		expect(armoured()).toBe(false);
	});

	it('has a rider hung off its side back in the saddle before the first of the armour is on (#4085)', () => {
		const ride = (k: number) => ({
			pose: { ...SEATED, hang: rideIn(k), squash: 0.05 * rideIn(k) },
			...{ roll: 0, lift: 0, road: { pitch: 0, roll: 0, lift: 0 } }
		});
		const NAMES = ['hips', 'lower_leg_R', 'foot_L', 'hand_R'];
		const where = () => NAMES.map((n) => at(joint(n, 'rider')));
		// As sat still, from the first lock on.
		for (const k of [0.12, 0.4]) {
			pose({ armour: { k, stance: null }, ride: null });
			const still = where();
			pose({ armour: { k, stance: null }, ride: ride(k) });
			where().forEach((p, i) =>
				expect(Vector3.Distance(p, still[i]!), NAMES[i]).toBeLessThan(1e-3)
			);
		}
		// And on the way there, and back, never at once.
		let last: Vector3[] | null = null;
		for (const k of [...Array.from({ length: 13 }, (_, i) => i / 100), 0.09, 0.06, 0.03, 0]) {
			pose({ armour: k ? { k, stance: null } : null, ride: ride(k) });
			const now = where();
			if (last) now.forEach((p, i) => expect(Vector3.Distance(p, last![i]!)).toBeLessThan(0.25));
			last = now;
		}
		expect(view.knee()).not.toBeNull();
		pose({ ride: null });
		expect(view.knee()).toBeNull();
	});

	it('stands where its rider sat, and walks and rolls the difference off unseen', () => {
		const behind = 0.375;
		// Nothing moves while it changes, nor as it stands or is put down elsewhere.
		expect(settledAt(0, 0.5, behind, 0.4, 0.016)).toBe(0);
		expect(settledAt(0, 1, behind, 0, 5)).toBe(0);
		expect(settledAt(0.1, 1, behind, 300, 0.016)).toBe(behind);
		expect(settledAt(0.1, 0, behind, 300, 0.016)).toBe(0);
		// Walking 6 m, or riding off, it is gone, a little each step.
		let [walks, rolls] = [0, behind];
		for (let i = 0; i < 60; i++) {
			const next = settledAt(walks, 1, behind, 0.1, 0.016);
			expect(next - walks).toBeLessThan(0.1 * 0.2);
			walks = next;
			rolls = settledAt(rolls, 0, behind, 0.4, 0.016);
		}
		expect(behind - walks).toBeLessThan(0.02);
		expect(rolls).toBeLessThan(0.001);

		const hips = () => at(joint('hips', 'armour')).z;
		const stance = createArmourLook();
		const drive = (vz: number) =>
			({
				heading: 0,
				vx: 0,
				vy: 0,
				vz,
				armour: { ...createArmour(), k: 1, up: true }
			}) as unknown as Drive;
		const stand = (z: number, vz: number, stride: number) =>
			pose({
				at: { x: 0, y: 0, z },
				armour: stance(drive(vz), { pitch: 0, stride, gait: 2.4 }, clock)
			});
		for (let i = 0; i < 30; i++) stand(0, 0, 0);
		expect(hips()).toBeCloseTo(-behind, 1);
		let z = 0;
		for (let i = 0; i < 90; i++) stand((z += 10 / 60), 10, z / 2.4);
		expect(hips() - z).toBeGreaterThan(-0.05);
	});

	it('burns its jets under the engines on its back, and they go with it', () => {
		pose({ armour: { k: 1, stance: null, burn: 1 } });
		const jet = view.meshes().find((m) => m.name === 'Cyclone afterburners')!;
		expect(jet.isEnabled()).toBe(true);
		at(root());
		const nozzle = Vector3.TransformCoordinates(
			Vector3.FromArray(jet.getVerticesData('position')!, 0),
			jet.computeWorldMatrix(true)
		);
		const back = at(joint('hips', 'armour'));
		expect(nozzle.y).toBeCloseTo(PACK_JET.up, 1);
		expect(back.z - nozzle.z).toBeCloseTo(PACK_JET.behind, 1);
		pose();
		expect(jet.isEnabled()).toBe(false);
	});

	it('burnt out in armour or on its wheels, is the same wreck, and is put right after', () => {
		pose({ armour: { k: 1, stance: null } });
		pose({ ridden: false, wreck: true });
		expect(armoured()).toBe(false);
		for (const name of WRECK.gone) expect(nodes(name)[0]!.scaling.length()).toBe(0);
		pose();
		for (const name of WRECK.gone) expect(nodes(name)[0]!.scaling.x).toBeCloseTo(1, 5);
	});

	it('wears the armour’s exhaust pipes from the first, parked, ridden and burnt out, on its bent tail (#4276)', () => {
		const pipe = () => at(nodes('pipe_L')[0]!);
		const off = () => {
			at(root());
			const own = nodes('Part.Turbina002')[0]!.getWorldMatrix().clone().invert();
			return Vector3.TransformCoordinates(pipe(), own);
		};
		const pipesOnly = () => mesh('shell').isEnabled() && !armoured();
		expect(pipesOnly()).toBe(true);
		const where = off();
		for (const how of [{ ridden: false }, { wreck: true, ridden: false }, {}]) {
			pose(how);
			expect(pipesOnly()).toBe(true);
			expect(Vector3.Distance(off(), where)).toBeLessThan(1e-4);
		}
		// Burnt out in the armour, it is a bike on its side with them on its tail again.
		pose({ armour: { k: 1, stance: null } });
		pose({ ridden: false, wreck: true });
		expect(Vector3.Distance(off(), where)).toBeLessThan(1e-4);
	});

	/** How burnt a mesh's paint is told to be. */
	const burnt = (m: { material: unknown }) =>
		(
			m.material as {
				pluginManager: { getPlugin(name: string): { burnt: number } | null };
			}
		).pluginManager.getPlugin('CycloneBurn')?.burnt;

	it.each([1, 0.5])(
		'blown with its rider %s of the way into armour, as core leaves it, all it draws is burnt',
		(k) => {
			const armour = { k, stance: null };
			for (let i = 0; i < 5; i++) pose({ armour });
			pose({ armour, wreck: true });
			const drawn = view.meshes().filter((m) => m.isEnabled() && /mesh$|shell$/.test(m.name));
			expect(drawn.map((m) => m.name)).toContain(mesh('shell').name);
			for (const m of drawn) expect(burnt(m), m.name).toBe(1);
			// Another bike's armour is its own paint.
			pose({ armour });
			expect(burnt(mesh('shell'))).toBe(0);
		}
	);

	it('lost in the armour, it stays upright and whole as it burns, and the next run’s is clean (#4089)', () => {
		const armour = (ms: number) => ({
			k: 1,
			stance: fallingPose(STANDING, { ahead: -1, right: 0 }, ms, 0),
			fell: Math.min(1, ms / 300)
		});
		for (const ms of [0, 150, 1000]) {
			pose({ armour: armour(ms), wreck: true });
			const { x, z } = root().rotationQuaternion!;
			expect(Math.hypot(x, z), `${ms} ms`).toBeLessThan(1e-6);
			expect(armoured()).toBe(true);
			expect(burnt(mesh('shell'))).toBeCloseTo(Math.min(1, ms / 300));
			for (const name of WRECK.gone) expect(nodes(name)[0]!.scaling.length()).toBeGreaterThan(0);
		}
		pose();
		expect(mesh('Cyclone mesh').isEnabled()).toBe(true);
		for (const end of ['shell', 'Cyclone mesh']) expect(burnt(mesh(end))).toBe(0);
	});

	it('lies where it blew: a wreck rolls nothing off', () => {
		const look = createArmourLook();
		let z = 0;
		const walk = () => {
			const drive = {
				...{ heading: 0, vx: 0, vy: 0, vz: 10 },
				armour: { ...createArmour(), k: 1, up: true }
			} as unknown as Drive;
			pose({
				at: { x: 0, y: 0, z: (z += 10 / 60) },
				armour: look(drive, { pitch: 0, stride: z / 2.4, gait: 2.4 }, clock)
			});
		};
		for (let i = 0; i < 90; i++) walk();
		const lies = () => root().position.z - z;
		for (const armour of [{ k: 1, stance: null }, null]) {
			pose({ at: { x: 0, y: 0, z }, armour, wreck: true });
			const first = lies();
			for (let i = 0; i < 120; i++) pose({ at: { x: 0, y: 0, z }, armour, wreck: true });
			expect(lies()).toBeCloseTo(first, 6);
		}
	});

	it('keeps its maker’s own form where the armour cannot load', async () => {
		view.dispose();
		const said = vi.spyOn(console, 'error').mockImplementation(() => {});
		const none = Promise.reject(new Error('404'));
		view = createCycloneView(scene, CITY_LOOK, Promise.resolve(files), none);
		await none.catch(() => {});
		await new Promise((done) => setTimeout(done));
		pose({ armour: { k: 1, stance: null } });
		expect(mesh('Cyclone mesh').isEnabled()).toBe(true);
		expect(view.meshes().some((m) => m.name.endsWith('shell'))).toBe(false);
		expect(said.mock.calls.filter(([what]) => String(what).includes('armour'))).toHaveLength(1);
		said.mockRestore();
	});
});
