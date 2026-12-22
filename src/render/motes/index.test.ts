import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOTES } from '../../core/motes/field';
import { WORLD_GROUP } from '../groups';
import { createMotes, MOTES_ALPHA_INDEX } from './index';

let engine: NullEngine;
let scene: Scene;
let camera: Camera;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	camera = new Camera('eye', Vector3.Zero(), scene);
});

afterEach(() => {
	scene.dispose();
	engine.dispose();
});

const build = (lowPower = false, reducedMotion = false) =>
	createMotes(scene, camera, MOTES.a, { lowPower, reducedMotion });

/** One game frame: the motes hear the game's dt, then the scene draws. */
function frame(motes: ReturnType<typeof build>, dtMs: number, move = 0, cut = false) {
	camera.position.z += move;
	motes.frame(dtMs, cut);
	scene.render();
}

describe('createMotes', () => {
	beforeEach(() => {
		// The raw clock keeps running whatever the game does: the motes must not read it.
		vi.spyOn(engine, 'getDeltaTime').mockReturnValue(16);
	});

	it('is one world mesh of four vertices a mote', () => {
		const { mesh } = build();
		expect(mesh.renderingGroupId).toBe(WORLD_GROUP);
		expect(mesh.getTotalVertices()).toBe(MOTES.a.count * 4);
		expect(mesh.getTotalIndices()).toBe(MOTES.a.count * 6);
		expect(mesh.alwaysSelectAsActiveMesh).toBe(true);
		expect(mesh.isPickable).toBe(false);
		// Explicit, so it never falls back to distance sorting against the plumes.
		expect(mesh.alphaIndex).toBe(MOTES_ALPHA_INDEX);
	});

	it('draws a quarter of them on a low-power device asking for reduced motion', () => {
		const { mesh } = build(true, true);
		expect(mesh.getTotalVertices()).toBe(Math.round(MOTES.a.count / 4) * 4);
	});

	it('stays hidden while the camera stands still and shows once it flies', () => {
		const motes = build();
		frame(motes, 16);
		frame(motes, 16);
		expect(motes.mesh.isVisible).toBe(false);
		for (let i = 0; i < 30; i++) frame(motes, 16, 2);
		expect(motes.mesh.isVisible).toBe(true);
	});

	it('holds the field while the game is paused (dt 0), however long the menu is open', () => {
		const motes = build();
		for (let i = 0; i < 30; i++) frame(motes, 16, 2);
		expect(motes.mesh.isVisible).toBe(true);
		for (let i = 0; i < 120; i++) frame(motes, 0);
		expect(motes.mesh.isVisible).toBe(true);
	});

	it('cuts on a reset, even a short jump at a high frame rate', () => {
		const motes = build();
		for (let i = 0; i < 60; i++) frame(motes, 4, 0.5);
		expect(motes.mesh.isVisible).toBe(true);
		// A reset moves the eye a few metres in one 240 Hz frame: a cut, not a 2,500 m/s streak.
		frame(motes, 4, -10, true);
		expect(motes.mesh.isVisible).toBe(false);
		for (let i = 0; i < 60; i++) frame(motes, 4, 0.5);
		expect(motes.mesh.isVisible).toBe(true);
	});
});
