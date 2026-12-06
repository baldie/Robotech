import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMission } from '../core/mission/sequencer';
import { createMissionView } from './mission';

// A stand-in intruder: a root with one textured part, as the glTF loader gives it.
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	ImportMeshAsync: async (url: string, scene: Scene) => {
		const root = new Mesh(url, scene);
		const part = CreateBox('intruder part', {}, scene);
		part.material = new StandardMaterial('intruder skin', scene);
		part.parent = root;
		return { meshes: [root, part] };
	}
}));

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

describe('mission view', () => {
	it('compiles the intruder shaders once it loads, not on the first frame of contact', async () => {
		const compile = vi.spyOn(Material.prototype, 'forceCompilationAsync');
		const scene = new Scene(engine);
		const view = createMissionView(scene);
		const idle = createMission();
		view.update(idle, idle, 0);
		await view.loaded;
		const part = scene.getMeshByName('intruder part')!;
		expect(part.isEnabled()).toBe(false);
		expect(compile).toHaveBeenCalledWith(part);
	});
});
