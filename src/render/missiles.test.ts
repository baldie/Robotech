import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FlightState } from '../core/flight/model';
import { createMissiles, stepMissiles, type Missile } from '../core/missile/missile';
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
	for (const m of state.slots as readonly Missile[]) m.live = false;
	view.frame(state, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(false);
	expect(visible('missile smoke')).toBe(true);
	for (let t = 0; t < MISSILE_LOOK.smokeLife + 100; t += STEP)
		view.frame(state, 1, STEP, eye, pixel);
	expect(visible('missile smoke')).toBe(false);
});

it('draws no burst of its own: a burst is a small boom (render/boom, #1303)', () => {
	const view = createMissileView(scene) as unknown as Record<string, unknown>;
	expect(view['burst']).toBeUndefined();
});

it('a reset clears the sky', () => {
	const view = createMissileView(scene);
	view.reset();
	view.frame(null, 1, STEP, eye, pixel);
	expect(visible('missile heads')).toBe(false);
});

it('gives each missile a body ahead of its star with a bright red cap at the front of it (#4532)', () => {
	const view = createMissileView(scene);
	const state = createMissiles();
	stepMissiles(state, true, true, craft, world, STEP);
	for (let i = 0; i < 20; i++) stepMissiles(state, false, true, craft, world, STEP);
	view.frame(state, 1, STEP, eye, pixel);
	const heads = mesh('missile heads');
	const at = heads.getVerticesData(VertexBuffer.PositionKind)!;
	const paint = heads.getVerticesData(VertexBuffer.ColorKind)!;
	const m = state.slots[0] as Missile;
	const speed = Math.hypot(m.velocity.x, m.velocity.y, m.velocity.z);
	/** How far ahead of core's missile each red point near it is, and each pale one. */
	const red: number[] = [];
	const pale: number[] = [];
	for (let v = 0; v < at.length / 3; v++) {
		const off = [0, 1, 2].map(
			(c) => at[v * 3 + c]! - [m.position.x, m.position.y, m.position.z][c]!
		);
		if (Math.hypot(...off) > 6 || Math.hypot(...off) < 1) continue;
		const ahead =
			(off[0]! * m.velocity.x + off[1]! * m.velocity.y + off[2]! * m.velocity.z) / speed;
		const [r, g, b] = [paint[v * 3]!, paint[v * 3 + 1]!, paint[v * 3 + 2]!];
		if (r > 0.7 && g < 0.1 && b < 0.1) red.push(ahead);
		else if (b > 0.7) pale.push(ahead);
	}
	expect(red.length).toBeGreaterThan(6);
	expect(Math.max(...red)).toBeCloseTo(MISSILE_LOOK.body.long, 1);
	expect(Math.min(...red)).toBeGreaterThanOrEqual(Math.max(0, ...pale) - 1e-3);
	// Two meshes still, whatever flies.
	expect(scene.meshes).toHaveLength(2);
	// Gone with its missile.
	for (const s of state.slots as readonly Missile[]) s.live = false;
	view.frame(state, 1, STEP, eye, pixel);
	expect(heads.isEnabled(false)).toBe(false);
});
