/** Core's armour landing reaches the knees of the Cyclone that came down, and no other (#3695). */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { box } from '../../core/collision/proxy';
import { CYCLONE_SIZE } from '../../core/drive';
import { createArmour } from '../../core/drive/armour';
import type { ParkedCar } from '../../core/drive/drive';
import type { Drive } from '../../core/drive/drive';
import { PILOT } from '../../core/onfoot/pilot';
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

describe('its rider (#4085)', () => {
	const parked = { id: 7, cls: 'cyclone', x: 0, y: 0, z: 0, heading: 0 } as ParkedCar;
	const ridden = {
		...{
			id: 7,
			cls: 'cyclone',
			seat: 'driver',
			x: 0,
			y: 0,
			z: 0,
			heading: 0,
			vx: 0,
			vy: 0,
			vz: 40
		},
		...{ steer: 1, roll: -0.6, pitch: 0, gas: 0, boost: 0, health: 10, dead: false }
	} as Drive;
	const run = (more: object, ms: number, land = 0) => {
		const scene = new Scene(new NullEngine());
		const view = createDriveView(scene, CITY_LOOK, [], { cyclones: [parked], ...more });
		if (land) view.landed(7, land);
		const at = { position: { x: 0, y: 0, z: 0 }, facing: 0 };
		for (let t = 0; t <= ms; t += 1000 / 60) view.frame(ridden, [], at, { x: 0, y: 2, z: -5 }, t);
		view.dispose();
		scene.dispose();
		return drawn[0]!;
	};

	it('folds as its wheels come down, by core’s word', () => {
		expect(run({}, 100, 10).ride!.pose.fold).toBeGreaterThan(0.3);
		drawn.length = 0;
		expect(run({}, 100).ride!.pose.fold).toBe(0);
	});

	it('is drawn further over with a knee down, core’s own lean left alone', () => {
		const { ride, stance } = run({}, 1000);
		expect(ride!.pose.hang).toBeGreaterThan(0.95);
		expect(stance.roll).toBeLessThan(-0.9);
		expect(ridden.roll).toBe(-0.6);
	});

	it('is told how the land lies across it, on the land and not over it', () => {
		const slope = (x: number) => 0.1 * x;
		expect(run({ ground: slope }, 50).ride!.road.roll).toBeCloseTo(Math.atan(0.1), 3);
		drawn.length = 0;
		expect(run({ ground: (x: number) => slope(x) - 3 }, 50).ride!.road.roll).toBe(0);
	});

	it('swings a leg over from the side they stood on, for everyone (#4181)', () => {
		const pose = (side: number, more: object = {}) => {
			drawn.length = 0;
			const scene = new Scene(new NullEngine());
			const cyclones = [{ ...parked, ...CYCLONE_SIZE }];
			const view = createDriveView(scene, CITY_LOOK, [], { cyclones, ...more });
			const still = { ...ridden, vz: 0, steer: 0, roll: 0 } as Drive;
			const at = { position: { x: 0, y: 0, z: 0 }, facing: 0 };
			const street = box({ x: 0, y: -1, z: 0 }, { x: 50, y: 1, z: 50 });
			view.frame(still, [], at, { x: 0, y: 2, z: -5 }, 0);
			view.gotOn(still, { x: side, y: 0, z: 0 }, { near: () => [street] }, PILOT);
			view.frame(still, [], at, { x: 0, y: 2, z: -5 }, 50);
			view.dispose();
			scene.dispose();
			return drawn[0]!.ride?.pose;
		};
		for (const side of [-1, 1]) {
			expect(pose(side)!.side).toBe(side);
			expect(pose(side)!.beside).toBeGreaterThan(0.5);
		}
		expect(pose(1, { ridePose: false })).toBeUndefined();
	});

	it('comes down into the saddle, no leg swung, where core says they fell onto it (#4263)', () => {
		const pose = (fell?: number) => {
			drawn.length = 0;
			const scene = new Scene(new NullEngine());
			const cyclones = [{ ...parked, ...CYCLONE_SIZE }];
			const view = createDriveView(scene, CITY_LOOK, [], { cyclones });
			const still = { ...ridden, vz: 0, steer: 0, roll: 0 } as Drive;
			const at = { position: { x: 0, y: 0, z: 0 }, facing: 0 };
			const street = box({ x: 0, y: -1, z: 0 }, { x: 50, y: 1, z: 50 });
			view.frame(null, [], null, { x: 0, y: 2, z: -5 }, 0);
			view.gotOn(still, { x: 0.3, y: 1.3, z: 0 }, { near: () => [street] }, PILOT, fell);
			view.frame(still, [], at, { x: 0, y: 2, z: -5 }, 17);
			view.dispose();
			scene.dispose();
			return drawn[0]!.ride!.pose;
		};
		expect(pose(10).drop).toBeGreaterThan(0.8);
		expect(pose(10).beside).toBe(0);
		expect([pose().drop, pose().beside > 0.5]).toEqual([0, true]);
	});

	it('sits as it did with ?ridepose=off', () => {
		const { ride, stance } = run({ ridePose: false }, 1000, 10);
		expect(ride).toBeNull();
		expect(stance.roll).toBeCloseTo(-0.6, 6);
	});
});
