import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { BOOM, BOOM_SIZE, BOOM_SMALL, createBooms, startBoom } from '../../core/boom/boom';
import type { CeilingBreach } from '../../core/arrival/arrival';
import { AIR_RUSH, airRushStreaks, wispPuffs, type AirRush } from '../../core/waves/airRush';
import { createBoomView } from '../boom';
import { shadowOptOut } from '../shadowPolicy';
import { createAirRushView } from './airRushView';

const hole: CeilingBreach = {
	kind: 'wall',
	hole: { x: 0, y: 400, z: 0 },
	half: { x: 0, y: 18, z: 30 },
	heading: { x: 1, y: 0, z: 0 }
};
const rush: AirRush = {
	seed: 4,
	index: 0,
	hole,
	to: { x: 500, y: 40, z: 100 },
	openAt: 400,
	stopAt: 5000,
	shutsAt: 4350
};
const eye = { x: 380, y: 250, z: 140 };

let scene: Scene;
beforeEach(() => void (scene = new Scene(new NullEngine())));
afterEach(() => scene.dispose());

it('is one mesh, off until the air goes and again once the last sheet is down (#2583)', () => {
	for (const lowPower of [false, true]) {
		const view = createAirRushView(scene, lowPower);
		const mesh = scene.meshes.at(-1) as Mesh;
		expect(shadowOptOut(mesh)?.reason).toBe('vfx');
		view.frame(null, 0, eye);
		view.frame(rush, 300, eye);
		expect(mesh.isEnabled()).toBe(false);
		view.frame(rush, 3500, eye);
		expect(mesh.isEnabled()).toBe(true);
		expect(view.drawn).toBeGreaterThan(airRushStreaks(lowPower) / 2);
		expect(view.drawn).toBeLessThanOrEqual(airRushStreaks(lowPower));
		expect(mesh.thinInstanceCount).toBe(view.drawn);
		view.frame(rush, rush.stopAt + 500, eye);
		expect(view.drawn).toBeGreaterThan(0);
		view.frame(rush, rush.stopAt + AIR_RUSH.flutterMs, eye);
		expect(mesh.isEnabled()).toBe(false);
		view.frame(rush, 3500, eye);
		view.frame(null, 3516, eye);
		expect(mesh.isEnabled()).toBe(false);
		view.dispose();
	}
});

it.each([
	['big', BOOM, BOOM_SIZE.breach, 0],
	['small one at its edge', BOOM_SMALL, BOOM_SIZE.breachEdge, 24]
] as const)(
	'bends the %s explosion outward, and draws it as ever without a rush',
	(_, tuning, size, z) => {
		const booms = createBooms(tuning);
		startBoom(booms, { x: 8, y: 400, z }, 0, { size });
		const view = createBoomView(scene, booms);
		const mean = () => {
			const p = view.mesh.getVerticesData('position')!;
			let sum = 0;
			for (let i = 0; i < view.drawn; i++) sum += p[i * 12]!;
			return sum / view.drawn;
		};
		view.frame(1300, eye);
		const plain = mean();
		view.frame(1300, eye, rush);
		expect(mean()).toBeLessThan(plain - 20);
		view.frame(1300, eye, null);
		expect(mean()).toBeCloseTo(plain, 6);
	}
);

it('draws the last wisps in the explosions’ own pool, and none once sealed or without a rush (#2776)', () => {
	const booms = createBooms(BOOM);
	const wisps = wispPuffs(false);
	const view = createBoomView(scene, booms, wisps);
	view.frame(3500, eye, rush);
	expect(view.drawn).toBeGreaterThan(0);
	expect(view.drawn).toBeLessThanOrEqual(wisps);
	expect(view.mesh.isEnabled()).toBe(true);
	view.frame(rush.stopAt + 1000, eye, rush);
	expect(view.mesh.isEnabled()).toBe(false);
	view.frame(3500, eye, null);
	expect(view.drawn).toBe(0);
	// A pool full of booms has no slot to spare: its size is never passed.
	for (let i = 0; i < BOOM.capacity; i++) startBoom(booms, { x: 900, y: 0, z: 0 }, 3000);
	view.frame(3500, eye, rush);
	expect(view.drawn).toBeLessThanOrEqual(BOOM.capacity * (BOOM.fire + BOOM.smoke));
});
