import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { box } from '../core/collision/proxy';
import { scorchSurfaces } from '../core/exhaust/scorch';
import {
	createFootprintPool,
	FADE_SECONDS,
	HOLD_SECONDS,
	layFootprint
} from '../core/foes/footprints';
import { DECAL_STEPS } from './decalDepth';
import { WORLD_GROUP } from './groups';
import { createFootprintView, FOOTPRINT_LOOK } from './footprintView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

const look = { ...FOOTPRINT_LOOK, hazeRange: [90, 2000, 0.88] } as const;
const surfaces = scorchSurfaces([box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 })]);
const fall = (x: number) => ({
	x,
	z: 0,
	top: 2,
	drop: 4,
	yaw: 0,
	side: 0 as const,
	shape: 0 as const,
	half: 2.5
});

it('lays over the street: blended, depth tested, never written, pulled forward by decalDepth (#839)', () => {
	const view = createFootprintView(scene, 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	expect(m.disableDepthWrite).toBe(true);
	expect(m.zOffset).toBeLessThan(0);
	expect(m.zOffsetUnits).toBe(-DECAL_STEPS);
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
	// Under the other marks on the street.
	expect(view.mesh.alphaIndex).toBeLessThan(0);
});

it('draws every print in one mesh, one draw call, and hides once they have faded', () => {
	const view = createFootprintView(scene, 32, look);
	const pool = createFootprintPool(32);
	expect(view.mesh.isVisible).toBe(false);
	layFootprint(pool, surfaces, fall(0), 0);
	layFootprint(pool, surfaces, fall(10), 0);
	view.frame(pool, 1);
	expect(view.drawn).toBe(2);
	expect(view.mesh.thinInstanceCount).toBe(2);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.triangles).toBe(64);
	view.frame(pool, HOLD_SECONDS + FADE_SECONDS + 1);
	expect(view.drawn).toBe(0);
	expect(view.mesh.isVisible).toBe(false);
	view.dispose();
});
