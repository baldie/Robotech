import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { box } from '../core/collision/proxy';
import { createWreckScorchPool, layWreckScorch, RETIRE_SECONDS } from '../core/combat/wreckScorch';
import { scorchSurfaces } from '../core/exhaust/scorch';
import { WORLD_GROUP } from './groups';
import { createWreckScorchView, WRECK_SCORCH_LOOK } from './wreckScorchView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

const look = { ...WRECK_SCORCH_LOOK, hazeRange: [90, 2000, 0.88] } as const;
const street = scorchSurfaces([box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 })]);

it('lies on the street: blended, depth tested, never written, pulled forward, under the other marks (#788)', () => {
	const view = createWreckScorchView(scene, 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	expect(m.disableDepthWrite).toBe(true);
	expect(m.zOffset).toBeLessThan(0);
	expect(m.zOffsetUnits).toBeLessThan(0);
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
	// Before the jets' scorch (0) and the bullet holes (1).
	expect(view.mesh.alphaIndex).toBeLessThan(0);
	expect(view.triangles).toBe(16);
});

it('draws every mark in one mesh, keeps them, and hides once the last has faded', () => {
	const view = createWreckScorchView(scene, 4, look);
	const pool = createWreckScorchPool(4);
	expect(view.mesh.isVisible).toBe(false);
	for (let i = 0; i < 3; i++) layWreckScorch(pool, street, { x: i * 20, y: 13, z: 0 }, 0);
	// Two kept, and the oldest fading out as the third retired it.
	view.frame(pool, 1);
	expect(view.drawn).toBe(3);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.mesh.thinInstanceCount).toBe(3);
	// Kept: an hour on, the two the pool keeps still show.
	view.frame(pool, 3600);
	expect(view.drawn).toBe(2);
	pool.marks.forEach((m) => (m.retired = 3600));
	view.frame(pool, 3600 + RETIRE_SECONDS);
	expect(view.drawn).toBe(0);
	expect(view.mesh.isVisible).toBe(false);
});
