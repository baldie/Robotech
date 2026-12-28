// The Cyclone in armour looks round as its rider does on foot (#3395): the foot
// stage's camera for the same look, in the same place, both ways.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChaseView } from '../../core/camera/chase';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import { ARMOUR } from '../../core/drive/armour';
import { createPilot, PILOT, type Pilot } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import { createFootStage, type FootStage } from './footStage';
import type { CityView } from './index';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

const layout = macrossCity(5, { avenue: false, hull: false });
const proxies = cityProxies(layout);
/** In the saddle of a Cyclone, `k` of the way into its armour. */
const seat = (k: number) => ({
	seat: 'driver' as const,
	right: 0,
	up: 0.4,
	ahead: 0,
	astride: 0,
	hidden: true,
	armour: k > 0 ? { k, legs: ARMOUR.legs, air: false } : undefined
});
const way = ({ eye, target }: ChaseView) => {
	const [x, y, z] = [target.x - eye.x, target.y - eye.y, target.z - eye.z];
	const far = Math.hypot(x, y, z);
	return { x: x / far, y: y / far, z: z / far };
};

describe('the armour’s camera beside the pilot’s own (#3395)', () => {
	let engine: NullEngine;
	let scene: Scene;
	let stage: FootStage;
	const world = createFootWorld(layout, proxies);
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
	});
	afterEach(() => {
		stage.dispose();
		scene.dispose();
		engine.dispose();
	});
	/** The view once it has settled there: on foot, or `k` of the way into armour (0: riding). */
	const view = (pilot: Pilot, k: number | null) => {
		stage.drive(k === null ? null : seat(k));
		let v: ChaseView | null = null;
		for (let i = 0; i < 90; i++) v = stage.frame(pilot, 16);
		return v!;
	};
	/** Doors onto the street. */
	const doors = Array.from({ length: 24 }, (_, i) => i * 7).flatMap((id) =>
		world
			.interior(id)
			.doors.filter((d) => d.street && d.y0 < 1)
			.slice(0, 1)
	);

	it('looks the same way for the same look, all round and all the way up and down', () => {
		const spot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		for (const yaw of [-3, -1.2, 0, 0.8, 2.4])
			for (const pitch of [PILOT.pitchMin, -0.5, 0, 0.5, PILOT.pitchMax]) {
				const pilot = { ...spot, yaw, pitch };
				const [foot, armour] = [way(view(pilot, null)), way(view(pilot, 1))];
				// The ground lifts either eye a little, looking steeply up (#397).
				if (pitch < 0.4)
					for (const a of ['x', 'y', 'z'] as const) expect(armour[a]).toBeCloseTo(foot[a], 5);
				else expect(armour.y).toBeGreaterThan(0.3);
			}
	});

	it('stays on its rider’s side of a street door with its back to it, as on foot', () => {
		expect(doors.length).toBeGreaterThan(8);
		for (const d of doors) {
			const [mx, mz] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
			const at = { x: mx + d.out[0] * 1.2, y: d.y0, z: mz + d.out[1] * 1.2 };
			const pilot = createPilot(at, Math.atan2(d.out[0], d.out[1]));
			const out = ({ eye }: ChaseView) => (eye.x - mx) * d.out[0] + (eye.z - mz) * d.out[1];
			expect(out(view(pilot, null)), 'on foot').toBeGreaterThan(0);
			expect(out(view(pilot, 1)), 'in armour').toBeGreaterThan(0);
		}
	});
});
