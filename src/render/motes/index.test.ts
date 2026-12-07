import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOTES } from '../../core/motes/field';
import { WORLD_GROUP } from '../groups';
import { createMotes } from './index';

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

describe('createMotes', () => {
	it('is one world mesh of four vertices a mote', () => {
		const mesh = createMotes(scene, camera, MOTES.a, { lowPower: false, reducedMotion: false });
		expect(mesh.renderingGroupId).toBe(WORLD_GROUP);
		expect(mesh.getTotalVertices()).toBe(MOTES.a.count * 4);
		expect(mesh.getTotalIndices()).toBe(MOTES.a.count * 6);
		expect(mesh.alwaysSelectAsActiveMesh).toBe(true);
		expect(mesh.isPickable).toBe(false);
	});

	it('draws a quarter of them on a low-power device asking for reduced motion', () => {
		const mesh = createMotes(scene, camera, MOTES.a, { lowPower: true, reducedMotion: true });
		expect(mesh.getTotalVertices()).toBe(Math.round(MOTES.a.count / 4) * 4);
	});

	it('stays hidden while the camera stands still and shows once it flies', () => {
		// NullEngine runs no frame clock of its own.
		vi.spyOn(engine, 'getDeltaTime').mockReturnValue(16);
		const mesh = createMotes(scene, camera, MOTES.a, { lowPower: false, reducedMotion: false });
		scene.render();
		scene.render();
		expect(mesh.isVisible).toBe(false);
		for (let i = 0; i < 30; i++) {
			camera.position.z += 2;
			scene.render();
		}
		expect(mesh.isVisible).toBe(true);
	});
});
