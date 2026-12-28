/**
 * A retry draws a wreck as a wreck (#3565). The view keeps each dead car's
 * squash by id with the clock it died at; a new run starts the clock over, so
 * a car wrecked sooner than last time was drawn whole until the old time came
 * round again.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import type { Drive } from '../../core/drive';
import { createDriveView } from './driveView';
import type { KitItems } from './kitView';
import { CITY_LOOK } from './looks';

vi.mock('./kitView', async (original) => ({
	...(await original<object>()),
	loadKit: async (scene: Scene): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('taxi', { size: 1 }, scene);
		box.setEnabled(false);
		return new Map([['rivercars/taxi', { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]]);
	}
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: () => new Promise(() => {})
}));

const placements: Placement[] = [0, 40].map((x) => ({
	item: 'rivercars/taxi',
	x,
	y: 2,
	z: 10,
	yaw: 0,
	scale: 1,
	prop: -1
}));
const ID = 1;

const driven = (dead: boolean): Drive => ({
	id: ID,
	cls: 'sedan',
	x: 41,
	y: 2.5,
	z: 12,
	heading: 0.7,
	health: dead ? 0 : 3,
	dead,
	vx: 0,
	vz: 0,
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
});

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
	const element = () => ({
		style: {},
		className: '',
		textContent: '',
		append() {},
		setAttribute() {},
		remove() {}
	});
	vi.stubGlobal('document', { createElement: element });
	vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => {
	scene.dispose();
	vi.unstubAllGlobals();
});

describe('a retry draws a car wrecked sooner than last time as a wreck (#3565)', () => {
	it('sinks it once its squash has run, on the second run too', async () => {
		const view = createDriveView(scene, CITY_LOOK, placements);
		await Promise.resolve();
		const eye = { x: 40, y: 4, z: 0 };
		const at = (dead: boolean, clock: number) => {
			const d = driven(dead);
			view.frame(d, [], { position: { x: d.x, y: d.y, z: d.z }, facing: d.heading }, eye, clock);
			return view.drawn(ID)!.lift;
		};
		// Run 1: alive, then dead late in the run.
		at(false, 40_000);
		at(true, 40_750);
		expect(at(true, 43_000), 'run 1: sunk').toBeLessThan(-0.1);
		// Run 2 on the same view, the clock back at 0; the car dies at 3.75 s.
		at(false, 0);
		at(false, 3_000);
		at(true, 3_750);
		expect(at(true, 6_000), 'run 2: sunk, long before 40 s').toBeLessThan(-0.1);
	});
});
