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
