import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { box } from '../core/collision/proxy';
import { scorchSurfaces } from '../core/exhaust/scorch';
import { clearCracks, crackFeet, createCrackPool, dropCracks } from '../core/guardian/hopCracks';
import { overlayKindOf, overlayPull } from './coplanar';
import { WORLD_GROUP } from './groups';
import { createCrackView, CRACK_LOOK } from './crackView';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

const look = { ...CRACK_LOOK, hazeRange: [90, 2000, 0.88] } as const;
const street = scorchSurfaces([box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 })]);
const land = (pool: ReturnType<typeof createCrackPool>, x: number, now = 0) =>
	crackFeet(
		pool,
		street,
		{ x, y: 11.37, z: 0 },
		11.37,
		{ x: 1, y: 0, z: 0 },
		15,
		now,
		() => 'concrete'
	);

it('lays over the surface: blended, depth tested, never written, pulled forward by the coplanar rule (#1028) (#804)', () => {
	const view = createCrackView(scene, 8, look);
	const m = view.material;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_PREMULTIPLIED);
	expect(m.disableDepthWrite).toBe(true);
	expect(m.zOffset).toBeLessThan(0);
	expect(m.zOffsetUnits).toBe(overlayPull('hopCrack').zOffsetUnits);
	expect(overlayKindOf(m)).toBe('hopCrack');
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
	expect(view.triangles).toBe(16);
});

it('draws every mark in one mesh, and hides with none left', () => {
	const view = createCrackView(scene, 8, look);
	const pool = createCrackPool(8);
	expect(view.mesh.isVisible).toBe(false);
	land(pool, 0);
	land(pool, 30);
	view.frame(pool, 1);
	expect(view.drawn).toBe(4);
	expect(view.mesh.isVisible).toBe(true);
	expect(view.mesh.thinInstanceCount).toBe(4);
	expect(scene.meshes.filter((m) => m.name === 'hopCracks')).toHaveLength(1);
	// An hour on, they are still there.
	view.frame(pool, 3600);
	expect(view.drawn).toBe(4);
	dropCracks(pool, (c) => c.x > 15);
	view.frame(pool, 3600);
	expect(view.drawn).toBe(2);
	clearCracks(pool);
	view.frame(pool, 3600);
	expect(view.drawn).toBe(0);
	expect(view.mesh.isVisible).toBe(false);
});
