import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createHolePool, HOLE_CAP, HOLE_LIFE, pushHole } from '../core/gun/holes';
import { overlayKindOf, overlayPull } from './coplanar';
import { WORLD_GROUP } from './groups';
import { createHoleView, HOLE_LOOK } from './holeView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

const look = { ...HOLE_LOOK, hazeRange: [90, 2000, 0.88] } as const;
const mark = (x: number, born = 0) => ({
	x,
	y: 0,
	z: 0,
	nx: 0,
	ny: 1,
	nz: 0,
	size: 0.5,
	born,
	kind: 'hole' as const
});

it('lays over the surface: blended, depth tested, never written, pulled forward by the coplanar rule (#1028) (#483, #486)', () => {
	const view = createHoleView(scene, 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	// Writing no depth, overlapping marks blend: they cannot fight each other.
	expect(m.disableDepthWrite).toBe(true);
	expect(m.zOffset).toBeLessThan(0);
	expect(m.zOffsetUnits).toBe(overlayPull('bulletHole').zOffsetUnits);
	expect(overlayKindOf(m)).toBe('bulletHole');
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
});

it('draws every mark in one mesh, one draw call, and hides once they have faded', () => {
	const view = createHoleView(scene, 8, look);
	const pool = createHolePool(8);
	expect(view.mesh.isVisible).toBe(false);
	pushHole(pool, mark(0));
	pushHole(pool, mark(2));
	pushHole(pool, { ...mark(4), kind: 'scuff' });
	view.frame(pool, 1);
	expect(view.drawn).toBe(3);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.mesh.thinInstanceCount).toBe(3);
	expect(scene.meshes.filter((m) => m.name === 'bulletHoles')).toHaveLength(1);
	view.frame(pool, HOLE_LIFE + 1);
	expect(view.drawn).toBe(0);
	expect(view.mesh.isVisible).toBe(false);
});

it('costs two triangles a mark at the cap, at most 400, as the smoke and fire pools do', () => {
	const view = createHoleView(scene, HOLE_CAP, look);
	expect(view.triangles).toBe(2 * HOLE_CAP);
	expect(view.triangles).toBeLessThanOrEqual(400);
	expect(view.mesh.getTotalIndices()).toBe(6);
});
