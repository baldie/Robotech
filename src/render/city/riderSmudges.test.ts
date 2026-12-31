// The Earth rider's smudges (#4072): what each share of health lost looks like,
// and that the rider in the saddle wears it (on foot: riderSmudges.foot.test).
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { SCOUT } from '../../core/earth/scout';
import type { ArmourLook } from './cycloneArmour';
import { CYCLONE_URLS, loadCyclone } from './cycloneModel';
import { createCycloneView, type CyclonePose } from './cycloneView';
import { CITY_LOOK } from './looks';
import { smudgesAt, smudgesOn } from './riderSmudges';

const CLAW = SCOUT.claw.damage;
const NONE = { brown: 0, red: 0 };

describe('what a hurt rider wears (#4072)', () => {
	it('is clean whole, brown after one claw, and brown with red after two', () => {
		expect(smudgesAt(0)).toEqual(NONE);
		const one = smudgesAt(CLAW);
		expect(one.brown).toBeGreaterThan(0.5);
		expect(one.red).toBe(0);
		const two = smudgesAt(CLAW * 2);
		expect(two.brown).toBe(1);
		expect(two.red).toBeGreaterThan(0.4);
	});

	it('shows from the lightest hurt, and as they mend loses the red first, then the brown', () => {
		expect(smudgesAt(0.05).brown).toBeGreaterThan(0);
		let last = smudgesAt(1);
		expect(last).toEqual({ brown: 1, red: 1 });
		for (let harm = 0.99; harm > 0; harm -= 0.01) {
			const now = smudgesAt(harm);
			expect(now.brown).toBeLessThanOrEqual(last.brown);
			expect(now.red).toBeLessThanOrEqual(last.red);
			// Never red without all of the brown under it.
			if (now.red > 0) expect(now.brown).toBe(1);
			last = now;
		}
		expect(last.red).toBe(0);
	});

	it('goes as the armour closes round them, and is all back once it is off', () => {
		expect(smudgesAt(0.9, 1)).toEqual(NONE);
		expect(smudgesAt(0.9, 0.5).brown).toBeLessThan(smudgesAt(0.9).brown);
		expect(smudgesAt(0.9, 0.5).brown).toBeGreaterThan(0);
		expect(smudgesAt(0.9, 0)).toEqual(smudgesAt(0.9));
	});
});

describe('the rider in the saddle wears it (#4072)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;
	beforeAll(async () => {
		// The pipeline's loader sets the decoders to the local ones: no network.
		await loadInBabylon(`public${CYCLONE_URLS.rider}`);
	});
	afterAll(() => engine.dispose());

	it('on the rider and not the bike, hidden in armour, and back as it was after', async () => {
		const files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
		const load = Promise.resolve(files);
		const view = createCycloneView(scene, CITY_LOOK, load);
		await load;
		const pose = (more: Partial<CyclonePose>) =>
			view.frame(
				{
					at: { x: 0, y: 0, z: 0 },
					heading: 0,
					steer: 0,
					stance: { pitch: 0, roll: 0, lift: 0 },
					ridden: true,
					...more
				},
				{ x: 0, y: 2, z: -6 },
				0
			);
		const worn = (name: string) =>
			smudgesOn(view.meshes().find((m) => m.name.startsWith(name))!.material);
		pose({ harm: 0.7 });
		expect(worn('Rider')).toEqual(smudgesAt(0.7));
		expect(worn('Rider')!.red).toBeGreaterThan(0);
		expect(worn('Cyclone')).toBeNull();
		const armour = { k: 1 } as ArmourLook;
		pose({ harm: 0.7, armour });
		expect(worn('Rider')).toEqual(NONE);
		pose({ harm: 0.7 });
		expect(worn('Rider')).toEqual(smudgesAt(0.7));
		// Off it, whoever gets on next is not wearing this one's.
		pose({ ridden: false });
		expect(worn('Rider')).toEqual(NONE);
		view.dispose();
	});
});
