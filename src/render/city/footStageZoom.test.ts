import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { box, type Box } from '../../core/collision/proxy';
import { ARMOUR } from '../../core/drive/armour';
import { seatSpot } from '../../core/drive/drive';
import { createPilot, PILOT } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import { createFootStage } from './footStage';
import type { CityView } from './index';
import { CITY_LOOK } from './looks';
import type { CarSeatPose } from './seatedPose';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

/** Zoomed all the way out, the camera still meets every wall and ceiling its boom reaches (#3396). */
describe('the zoomed-out camera and the walls (#3396)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	const FAR = { scale: 1.5, firstPerson: false };
	const layout = macrossCity(5, { avenue: false, hull: false });
	// Out past the city's edge, with nothing about but the one box.
	const AT = { x: 5000, y: 0, z: 5000 };
	/** The eye once settled, the pilot looking along +z at `pitch`, with only `solid` there. */
	function eyeWith(solid: Box, pitch: number, seat: CarSeatPose | null = null) {
		const world = createFootWorld(layout, [solid]);
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
		stage.drive(seat);
		const pilot = { ...createPilot(AT, 0), pitch };
		for (let i = 0; i < 120; i++) stage.frame(pilot, 16, FAR);
		const { eye } = stage.frame(pilot, 16, FAR)!;
		stage.dispose();
		return { x: eye.x - AT.x, y: eye.y - AT.y, z: eye.z - AT.z };
	}
	/** A wall whose face is `d` metres behind the pilot; a ceiling `h` over their feet. */
	const wall = (d: number) => box({ x: AT.x, y: 10, z: AT.z - d - 1 }, { x: 30, y: 20, z: 1 });
	const ceiling = (h: number) => box({ x: AT.x, y: h + 1, z: AT.z }, { x: 30, y: 1, z: 30 });
	const nothing = box({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });

	const car: CarSeatPose = { seat: 'driver', ...seatSpot({ hw: 0.9, hd: 2.2, h: 1.5 }, 'driver') };
	const flying: CarSeatPose = {
		...car,
		astride: 0.8,
		armour: { k: 1, legs: ARMOUR.legs, air: true }
	};

	it.each([
		['on foot', null, 4.3],
		['in a car', car, 10.3],
		['in armour off the ground', flying, 10.5]
	] as const)('%s, stays this side of a wall behind', (_, seat, d) => {
		// With nothing there the eye would be past where the wall is.
		expect(eyeWith(nothing, 0, seat).z).toBeLessThan(-d);
		expect(eyeWith(wall(d), 0, seat).z).toBeGreaterThan(-d);
	});

	it.each([
		['on foot', null, 5.4],
		['in a car', car, 7.5],
		['in armour off the ground', flying, 8]
	] as const)('%s, stays under a ceiling, looking down', (_, seat, h) => {
		expect(eyeWith(nothing, PILOT.pitchMin, seat).y).toBeGreaterThan(h);
		expect(eyeWith(ceiling(h), PILOT.pitchMin, seat).y).toBeLessThan(h);
	});
});

/** Switching between on foot, armour and the motorcycle gives each its own camera, at the same zoom (#3395). */
describe('the zoom through a change of seat (#3395)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	const layout = macrossCity(5, { avenue: false, hull: false });
	const AT = { x: 5000, y: 0, z: 5000 };
	const bike: CarSeatPose = {
		seat: 'driver',
		...seatSpot({ hw: 0.9, hd: 2.2, h: 1.5 }, 'driver'),
		astride: 0.8
	};
	const armoured: CarSeatPose = { ...bike, armour: { k: 1, legs: ARMOUR.legs, air: false } };
	const NEAR = { scale: 0.5, firstPerson: false };
	const OUT = { scale: 1.5, firstPerson: false };
	const FP = { scale: 0.5, firstPerson: true };

	function stage() {
		const world = createFootWorld(layout, []);
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		return createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
	}
	const pilot = { ...createPilot(AT, 0), pitch: 0 };
	type Stage = ReturnType<typeof stage>;
	/** The eye relative to the pilot after settling in `seat` at `zoom`, `pilot` standing or moving on. */
	function eye(s: Stage, seat: CarSeatPose | null, zoom: typeof NEAR, moving = false) {
		s.drive(seat);
		let last = null;
		for (let i = 0; i < 120; i++) {
			const p = moving ? { ...pilot, position: { ...AT, z: AT.z + i * 0.05 } } : pilot;
			last = s.frame(p, 16, zoom)!;
		}
		const at = moving ? AT.z + 119 * 0.05 : AT.z;
		return { x: last!.eye.x - AT.x, y: last!.eye.y, z: last!.eye.z - at };
	}

	it.each([false, true])(
		'gives each seat its own boom, and on foot again what it was (moving: %s)',
		(moving) => {
			const s = stage();
			const foot = eye(s, null, NEAR, moving);
			const onBike = eye(s, bike, NEAR, moving);
			const inSuit = eye(s, armoured, NEAR, moving);
			const back = eye(s, null, NEAR, moving);
			// The bike keeps its own chase boom: the zoom does not flatten them into one.
			expect(Math.abs(onBike.z - foot.z)).toBeGreaterThan(0.3);
			// Armour shares the pilot's shoulder boom, from its own taller head.
			expect(inSuit.z).toBeCloseTo(foot.z, 3);
			expect(inSuit.y).toBeGreaterThan(foot.y);
			expect(back.z).toBeCloseTo(foot.z, 3);
			expect(back.y).toBeCloseTo(foot.y, 3);
			s.dispose();
		}
	);

	it('keeps the zoom across the seats, first person to the head and back out', () => {
		const s = stage();
		for (const seat of [null, bike, armoured]) {
			const near = eye(s, seat, NEAR);
			const far = eye(s, seat, OUT);
			const head = eye(s, seat, FP);
			const again = eye(s, seat, NEAR);
			// Farther out is further back; first person is at the head, ahead of both.
			expect(far.z).toBeLessThan(near.z);
			expect(head.z).toBeGreaterThan(near.z);
			// Scrolling back out returns to the closest third-person view exactly.
			expect(again.z).toBeCloseTo(near.z, 3);
			expect(again.y).toBeCloseTo(near.y, 3);
		}
		s.dispose();
	});
});
