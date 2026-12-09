import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { seeded } from '../core/breach/random';
import { FIRE } from '../core/smoke/column';
import { addEmitter, createSmokeSystem, prewarm } from '../core/smoke/system';
import { WORLD_GROUP } from './groups';
import { CITY_SMOKE_LOOK, createSmokeView } from './smokeView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, -30), scene);
});
afterEach(() => engine.dispose());

const look = {
	...CITY_SMOKE_LOOK,
	key: [0, 1, 0],
	haze: [1, 1, 1],
	hazeRange: [90, 2000, 0.8]
} as const;

it('is translucent: blended, depth tested but never written (#402)', () => {
	const view = createSmokeView(scene, 'smoke', 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	expect(m.disableDepthWrite).toBe(true);
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
});

it('is one mesh drawing every live puff as a thin instance, hidden when there are none', () => {
	const view = createSmokeView(scene, 'smoke', 32, look);
	const sys = createSmokeSystem(32, seeded(1));
	expect(scene.meshes).toHaveLength(1);
	view.frame(sys, 0, Infinity);
	expect(view.mesh.isVisible).toBe(false);
	const e = addEmitter(sys, FIRE, { at: { x: 0, y: 0, z: 0 }, cap: 12, rate: 20 });
	prewarm(sys, e, 0);
	view.frame(sys, 0, Infinity);
	expect(view.drawn).toBeGreaterThan(0);
	expect(view.drawn).toBeLessThanOrEqual(12);
	expect(view.mesh.thinInstanceCount).toBe(view.drawn);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.mesh.getTotalIndices()).toBe(6);
});
