// Your own pilot climbing back into the Veritech (#4084): core has them in it at the
// press, and the stage goes on drawing them on the way up, the seat empty until then.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import { NO_STREAM } from '../../core/city/stream';
import { STEP_MS } from '../../core/loop';
import { createPilot, PILOT } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import type { Climbed } from '../climb';
import { createFootStage } from './footStage';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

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

const layout = macrossCity(5);
const feet = createPilot({ x: -4.4, y: 0, z: 0.5 }, 0);
const machine: Climbed = { at: { x: 0, y: 7.9, z: 0 }, turn: { x: 0, y: 0, z: 0, w: 1 }, stand: 0 };

/** On foot by the machine a frame, then in it: how many frames the climb in is drawn for. */
function framesIn(before: (stage: ReturnType<typeof createFootStage>) => void, climbs = true) {
	const world = createFootWorld(layout, cityProxies(layout), { stream: NO_STREAM });
	const city = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
	const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { stream: false });
	const at = climbs ? machine : null;
	before(stage);
	stage.climb(at, null);
	stage.frame(feet, STEP_MS);
	expect(stage.climbsIn).toBe(false);
	let n = 0;
	for (let i = 0; i < 60; i++) {
		stage.climb(at, i ? null : 'in');
		stage.frame(null, STEP_MS);
		if (stage.climbsIn) n++;
		else break;
	}
	stage.dispose();
	return n;
}

it('draws the climb in for under half a second, and none with nothing to climb or lost where they stood (#4084)', () => {
	const n = framesIn(() => {});
	expect(n * STEP_MS).toBeGreaterThan(300);
	expect(n * STEP_MS).toBeLessThan(500);
	expect(framesIn(() => {}, false)).toBe(0);
	expect(framesIn((stage) => stage.downed(true))).toBe(0);
});
