import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
	BOOM,
	BOOM_SIZE,
	boomPuffs,
	boomTime,
	clearBooms,
	createBooms,
	startBoom
} from '../core/boom/boom';
import { NEAR_FADE, createBoomView, nearFade } from './boom';
import { WORLD_GROUP } from './groups';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, -30), scene);
});
afterEach(() => engine.dispose());

const eye = { x: 0, y: 0, z: -200 };

it('is one blended mesh in the world, off until a boom goes up and off again once it is over (#797)', () => {
	const booms = createBooms(BOOM);
	const view = createBoomView(scene, booms);
	expect(scene.meshes).toHaveLength(1);
	const m = view.mesh.material as ShaderMaterial;
	expect(m.needAlphaBlending()).toBe(true);
	expect(m.alphaMode).toBe(Constants.ALPHA_COMBINE);
	expect(m.disableDepthWrite).toBe(true);
	expect(view.mesh.renderingGroupId).toBe(WORLD_GROUP);
	view.frame(0, eye);
	expect(view.mesh.isEnabled()).toBe(false);
	startBoom(booms, { x: 0, y: 50, z: 0 }, 100);
	view.frame(100, eye);
	expect(view.mesh.isEnabled()).toBe(true);
	view.frame(900, eye);
	expect(view.drawn).toBeGreaterThan(0);
	expect(view.drawn).toBeLessThanOrEqual(boomPuffs(BOOM));
	view.frame(100 + BOOM.lifeMs, eye);
	expect(view.mesh.isEnabled()).toBe(false);
	expect(view.drawn).toBe(0);
});

it('draws its puffs far to near, so the cels lay over each other the right way round', () => {
	const booms = createBooms(BOOM);
	const view = createBoomView(scene, booms);
	startBoom(booms, { x: 0, y: 0, z: 0 }, 0);
	startBoom(booms, { x: 30, y: 10, z: 60 }, 200);
	view.frame(700, eye);
	const pos = view.mesh.getVerticesData(VertexBuffer.PositionKind)!;
	const dist = (k: number) =>
		Math.hypot(pos[k * 12]! - eye.x, pos[k * 12 + 1]! - eye.y, pos[k * 12 + 2]! - eye.z);
	expect(view.drawn).toBeGreaterThan(10);
	for (let k = 1; k < view.drawn; k++) expect(dist(k)).toBeLessThanOrEqual(dist(k - 1) + 1e-3);
});

it('shows no puff of a cleared boom when the next one goes up after a retry (#3103)', () => {
	const booms = createBooms(BOOM);
	const view = createBoomView(scene, booms);
	startBoom(booms, { x: 1000, y: 0, z: 0 }, 0);
	view.frame(700, eye);
	clearBooms(booms);
	view.frame(701, eye);
	startBoom(booms, { x: 0, y: 0, z: 0 }, 701);
	view.frame(900, eye);
	const params = view.mesh.getVerticesData('params')!;
	const colors = view.mesh.getVerticesData(VertexBuffer.ColorKind)!;
	for (let k = view.drawn; k < params.length / 16; k++) {
		expect(params[k * 16]! > 0 && colors[k * 16 + 3]! > 0).toBe(false);
	}
});

it('never draws more than its pool, however many booms go up', () => {
	const booms = createBooms(BOOM);
	const view = createBoomView(scene, booms);
	for (let i = 0; i < 20; i++) startBoom(booms, { x: i * 10, y: 0, z: 0 }, i);
	view.frame(400, eye);
	expect(view.drawn).toBeLessThanOrEqual(BOOM.capacity * boomPuffs(BOOM));
});

it('fades a puff out as the eye comes into it, so flying through never fills the screen', () => {
	expect(nearFade(0, 10)).toBe(0);
	expect(nearFade(10 * 10, 10)).toBe(0);
	expect(nearFade(18 * 18, 10)).toBeGreaterThan(0);
	expect(nearFade(18 * 18, 10)).toBeLessThan(1);
	expect(nearFade(NEAR_FADE * 10 * NEAR_FADE * 10, 10)).toBe(1);
	expect(nearFade(1e6, 10)).toBe(1);
});

it('draws an Invid boom at half the intruder’s width and height (#3693)', () => {
	const measure = (size: number) => {
		const s = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, -30), s);
		const booms = createBooms(BOOM);
		const view = createBoomView(s, booms);
		startBoom(booms, { x: 0, y: 0, z: 0 }, 0, { size });
		view.frame(500 * boomTime(size), eye);
		const pos = view.mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const params = view.mesh.getVerticesData('params')!;
		let minX = Infinity,
			maxX = -Infinity,
			minY = Infinity,
			maxY = -Infinity;
		for (let k = 0; k < view.drawn; k++) {
			const x = pos[k * 12]!;
			const y = pos[k * 12 + 1]!;
			const r = params[k * 16]!;
			minX = Math.min(minX, x - r);
			maxX = Math.max(maxX, x + r);
			minY = Math.min(minY, y - r);
			maxY = Math.max(maxY, y + r);
		}
		const drawn = view.drawn;
		s.dispose();
		return { drawn, width: maxX - minX, height: maxY - minY };
	};
	const full = measure(BOOM_SIZE.kill);
	const invid = measure(BOOM_SIZE.invid);
	expect(invid.drawn).toBe(full.drawn);
	expect(invid.width / full.width).toBeCloseTo(0.5, 4);
	expect(invid.height / full.height).toBeCloseTo(0.5, 4);
	const small = measure(BOOM_SIZE.invidSmall);
	expect(small.drawn).toBe(full.drawn);
	expect(small.width / invid.width).toBeCloseTo(0.6, 4);
	expect(small.height / invid.height).toBeCloseTo(0.6, 4);
});
