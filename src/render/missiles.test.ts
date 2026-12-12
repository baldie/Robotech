import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FlightState } from '../core/flight/model';
import { createMissiles, stepMissiles } from '../core/missile/missile';
import { WORLD_GROUP } from './groups';
import { createMissileView, MISSILE_LOOK } from './missiles';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

const STEP = 1000 / 60;
const eye = { x: 0, y: 20, z: -40 };
const pixel = 0.001;
const craft: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 150
};
const world = { occluders: null, target: { x: 0, y: 0, z: 700 } };
const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
const visible = (name: string) => mesh(name).isEnabled(false);

it('is two meshes in the world group, hidden until a salvo flies (#221)', () => {
	const view = createMissileView(scene);
	view.frame(createMissiles(), 1, STEP, eye, pixel);
	for (const name of ['missile smoke', 'missile heads']) {
		expect(mesh(name).renderingGroupId).toBe(WORLD_GROUP);
		expect(visible(name)).toBe(false);
	}
	expect(scene.meshes).toHaveLength(2);
});

it('draws a head and a smoke trail behind every missile, then lets the smoke fade', () => {
	const view = createMissileView(scene);
	const state = createMissiles();
	stepMissiles(state, true, true, craft, world, STEP);
	const positions = mesh('missile smoke').getVerticesData(VertexBuffer.PositionKind)!;
	const before = positions;
	for (let i = 0; i < 40; i++) {
		stepMissiles(state, false, true, craft, world, STEP);
		view.frame(state, 1, STEP, eye, pixel);
	}
	expect(visible('missile smoke')).toBe(true);
	expect(visible('missile heads')).toBe(true);
	// The same buffer, rewritten in place: nothing allocated per frame.
	expect(mesh('missile smoke').getVerticesData(VertexBuffer.PositionKind)).toBe(before);
	// Every missile gone (a restart of the pool), the smoke hangs on, then goes.
	for (const m of state.slots) m.live = false;
	view.frame(state, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(false);
	expect(visible('missile smoke')).toBe(true);
	for (let t = 0; t < MISSILE_LOOK.smokeLife + 100; t += STEP)
		view.frame(state, 1, STEP, eye, pixel);
	expect(visible('missile smoke')).toBe(false);
});

it('pops a star where a missile bursts, gone after its life', () => {
	const view = createMissileView(scene);
	view.burst([{ at: { x: 0, y: 0, z: 300 }, onTarget: true }]);
	view.frame(null, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(true);
	for (let t = 0; t < MISSILE_LOOK.hitMs + 50; t += STEP) view.frame(null, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(false);
});

it('a reset clears the sky', () => {
	const view = createMissileView(scene);
	view.burst([{ at: { x: 0, y: 0, z: 300 }, onTarget: false }]);
	view.reset();
	view.frame(null, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(false);
});
