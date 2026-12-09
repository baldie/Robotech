import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Shot } from '../core/gun/gun';
import { WORLD_GROUP } from './groups';
import { createGunView, GUN_LOOK, TRACER_SLOTS } from './gun';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

const eye = { x: 0, y: 10, z: -20 };
const muzzle = { x: 2, y: 8, z: 0 };
const pixel = 0.001;
const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
const extent = (name: string) => {
	const p = mesh(name).getVerticesData(VertexBuffer.PositionKind)!;
	let max = 0;
	for (const v of p) max = Math.max(max, Math.abs(v));
	return max;
};
const shot = (z: number, lands: Shot['lands'] = 'world'): Shot => ({
	to: { x: 0, y: 10, z },
	travelMs: (z / 1500) * 1000,
	lands
});

it('is two meshes in the world group, hidden until something fires (#220)', () => {
	createGunView(scene);
	for (const name of ['gun tracers', 'gun flashes']) {
		expect(mesh(name).renderingGroupId).toBe(WORLD_GROUP);
		expect(mesh(name).isEnabled(false)).toBe(false);
	}
	expect(scene.meshes).toHaveLength(2);
});

it('flies a tracer from the muzzle to where the round lands, flashing the muzzle', () => {
	const view = createGunView(scene);
	view.fire([shot(300)], muzzle);
	view.frame(16, eye, pixel);
	expect(mesh('gun tracers').isEnabled(false)).toBe(true);
	expect(mesh('gun flashes').isEnabled(false)).toBe(true);
	// Partway out: no further than the round has flown.
	expect(extent('gun tracers')).toBeLessThan(40);
	view.frame(100, eye, pixel);
	expect(extent('gun tracers')).toBeGreaterThan(100);
	expect(extent('gun tracers')).toBeLessThan(300);
});

it('pops a star where it lands, then clears everything', () => {
	const view = createGunView(scene);
	view.fire([shot(300)], muzzle);
	view.frame(210, eye, pixel);
	// Landed within one slow frame: the tracer still shows once, at its end, and the impact at 300 m.
	expect(mesh('gun tracers').isEnabled(false)).toBe(true);
	expect(extent('gun flashes')).toBeGreaterThan(295);
	view.frame(16, eye, pixel);
	expect(mesh('gun tracers').isEnabled(false)).toBe(false);
	view.frame(GUN_LOOK.impactMs + 1, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});

it('pops nothing for a round spent past its range', () => {
	const view = createGunView(scene);
	view.fire([shot(900, 'none')], null);
	view.frame(700, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});

it('holds a full second of fire in its pool, no slot reused before its round lands', () => {
	const view = createGunView(scene);
	for (let i = 0; i < 20; i++) {
		view.fire([shot(600)], muzzle);
		view.frame(50, eye, pixel);
	}
	expect(TRACER_SLOTS).toBeGreaterThanOrEqual(20 * 0.6 + 4);
	expect(scene.meshes).toHaveLength(2);
});

it('blooms the kill, and a reset clears it', () => {
	const view = createGunView(scene);
	view.kill({ x: 0, y: 40, z: 300 });
	view.frame(16, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(true);
	view.reset();
	view.frame(16, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});
