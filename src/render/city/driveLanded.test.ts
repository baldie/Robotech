/** Core's armour landing reaches the knees of the Cyclone that came down, and no other (#3695). */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it, vi } from 'vitest';
import { createArmour } from '../../core/drive/armour';
import type { ParkedCar } from '../../core/drive/drive';
import type { Drive } from '../../core/drive/drive';
import type { CyclonePose } from './cycloneView';
import { createDriveView } from './driveView';
import { CITY_LOOK } from './looks';

/** What each Cyclone's view was last told, in the order they were made. */
const drawn = vi.hoisted((): (CyclonePose | null)[] => []);
vi.mock('./cycloneView', async (original) => ({
	...(await original<object>()),
	loadCyclone: () => new Promise(() => {}),
	createCycloneView: () => {
		const k = drawn.push(null) - 1;
		return {
			show() {},
			frame: (state: CyclonePose) => (drawn[k] = state),
			dispose() {}
		};
	}
}));
vi.mock('./randModel', async (original) => ({
	...(await original<object>()),
	loadRand: () => new Promise(() => {})
}));
afterEach(() => {
	drawn.length = 0;
});

it('bends the ridden one’s knees, by its id', () => {
	const scene = new Scene(new NullEngine());
	const parked = (id: number) =>
		({ id, cls: 'cyclone', x: 0, y: 0, z: 0, heading: 0 }) as ParkedCar;
	const view = createDriveView(scene, CITY_LOOK, [], { cyclones: [parked(4), parked(7)] });
	const drive = {
		...{ id: 7, cls: 'cyclone', seat: 'driver', x: 0, y: 0, z: 0, heading: 0, vx: 0, vy: 0, vz: 0 },
		...{ steer: 0, roll: 0, pitch: 0, gas: 0, boost: 0, health: 10, dead: false },
		armour: { ...createArmour(), up: true, k: 1 }
	} as Drive;
	let clock = 0;
	const squat = (frames: number) => {
		let most = 0;
		for (let i = 0; i < frames; i++) {
			const at = { position: { x: 0, y: 0, z: 0 }, facing: 0 };
			const walker = { pitch: 0, stride: 0, gait: 0 };
			view.frame(drive, [], at, { x: 0, y: 2, z: -5 }, (clock += 1000 / 60), undefined, walker);
			most = Math.max(most, drawn[1]!.armour!.stance!.squat!);
		}
		return most;
	};
	expect(squat(30)).toBe(0);
	view.landed(4, 20);
	expect(squat(30)).toBe(0);
	view.landed(7, 20);
	expect(squat(30)).toBeGreaterThan(0.25);
	view.dispose();
	scene.dispose();
});
