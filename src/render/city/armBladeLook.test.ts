// The arm blade's swing as it is drawn (#3817): the right arm across the front, and one white arc.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARM_BLADE } from '../../core/drive/armBlade';
import { createArmour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { shadowOptOut } from '../shadowPolicy';
import { createArmourLook } from './cycloneArmour';
import { CYCLONE_URLS, loadCyclone, type CycloneModels } from './cycloneModel';
import { createCycloneView } from './cycloneView';
import { CITY_LOOK } from './looks';
import { loadRand, RAND_URL } from './randModel';

const TICK = 1000 / 60;
const WALKER = { pitch: 0, stride: 0, gait: 1 };

const driveOf = (slash?: number): Drive =>
	({
		...{ id: 0, cls: 'cyclone', seat: 'driver', x: 0, y: 0, z: 0, heading: 0 },
		...{ vx: 0, vy: 0, vz: 16, steer: 0, roll: 0, pitch: 0, gas: 0, boost: 0 },
		...{ health: 3, dead: false },
		armour: {
			...createArmour(),
			...{ up: true, k: 1, hover: true },
			...(slash === undefined ? {} : { slash: { ms: slash } })
		}
	}) as Drive;

describe('the arm blade as it is drawn (#3817)', () => {
	const scene = new Scene(new NullEngine());
	const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;
	let files: CycloneModels;
	beforeAll(async () => {
		await loadInBabylon(`public${CYCLONE_URLS.rider}`);
		files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
	});
	afterAll(() => scene.dispose());

	it('sweeps the right arm across once, one arc with it, and puts both away', async () => {
		const armour = loadRand(scene, data(RAND_URL));
		const view = createCycloneView(scene, CITY_LOOK, Promise.resolve(files), armour);
		await armour;
		await new Promise((done) => setTimeout(done));
		const look = createArmourLook();
		const arc = () => scene.meshes.find((m) => m.name === 'Cyclone arm blade arc');
		let clock = 0;
		const frame = (slash?: number) => {
			clock += TICK;
			view.frame(
				{
					...{ at: { x: 0, y: 0, z: 0 }, heading: 0, steer: 0 },
					stance: { pitch: 0, roll: 0, lift: 0 },
					...{ ridden: true, running: true, armour: look(driveOf(slash), WALKER, clock) }
				},
				{ x: 0, y: 2, z: -6 },
				clock
			);
			const root = scene.transformNodes.find((n) => n.name === 'Cyclone' && !n.parent)!;
			const hand = root.getChildTransformNodes(false, (n) => n.name === 'hand_R').at(-1)!;
			for (const n of [hand.parent!.parent!, hand.parent!, hand]) n.computeWorldMatrix(true);
			return hand.getAbsolutePosition().clone();
		};
		for (let t = 0; t < 60; t++) frame();
		const rest = frame();
		expect(arc()).toBeDefined();
		expect(arc()!.isEnabled()).toBe(false);
		expect(shadowOptOut(arc()!)?.reason).toBe('vfx');

		const hands: { x: number; z: number }[] = [];
		let lit = 0;
		for (let ms = 0; ms < ARM_BLADE.gapMs; ms += TICK) {
			hands.push(frame(ms));
			if (arc()!.isEnabled()) lit++;
		}
		// From out on its right, round the front, to its left.
		const xs = hands.map((h) => h.x);
		const [out, over] = [xs.indexOf(Math.max(...xs)), xs.indexOf(Math.min(...xs))];
		expect(out).toBeLessThan(over);
		expect(xs[over]!).toBeLessThan(rest.x - 0.3);
		expect(Math.max(...hands.map((h) => h.z))).toBeGreaterThan(rest.z + 0.1);
		// A few frames of it.
		expect(lit).toBeGreaterThan(4);
		expect(lit).toBeLessThan(18);
		for (let t = 0; t < 30; t++) frame();
		expect(arc()!.isEnabled()).toBe(false);
		expect(frame().subtract(rest).length()).toBeLessThan(0.05);
		view.dispose();
	});
});
