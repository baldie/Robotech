import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { box } from '../core/collision/proxy';
import { createScorchPool, LIFE_SECONDS, scorchJets, scorchSurfaces } from '../core/exhaust/scorch';
import { WORLD_GROUP } from './groups';
import { createScorchView, SCORCH_LOOK } from './scorchView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

const look = { ...SCORCH_LOOK, hazeRange: [90, 2000, 0.88] } as const;

it('lays over the surface: blended, depth tested, never written, pulled forward (#414)', () => {
	const view = createScorchView(scene, 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	expect(m.disableDepthWrite).toBe(true);
	expect(m.zOffset).toBeLessThan(0);
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
	// Before the smoke, which keeps the default alphaIndex.
	expect(view.mesh.alphaIndex).toBeLessThan(Number.MAX_VALUE);
});

it('draws every live mark in one mesh, and hides once they have faded', () => {
	const view = createScorchView(scene, 8, look);
	const pool = createScorchPool(8);
	expect(view.mesh.isVisible).toBe(false);
	const street = scorchSurfaces([box({ x: 0, y: -1, z: 0 }, { x: 100, y: 1, z: 100 })]);
	const jet = (x: number) => ({
		origin: { x, y: 5, z: 0 },
		direction: { x: 0, y: -1, z: 0 },
		length: 6,
		heat: 1,
		burst: 0
	});
	scorchJets(pool, street, [jet(0), jet(20), jet(40)], 0);
	view.frame(pool, 1);
	expect(view.drawn).toBe(3);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.mesh.thinInstanceCount).toBe(3);
	view.frame(pool, LIFE_SECONDS + 1);
	expect(view.drawn).toBe(0);
	expect(view.mesh.isVisible).toBe(false);
});
