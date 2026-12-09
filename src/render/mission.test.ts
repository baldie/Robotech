import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMission, type MissionState } from '../core/mission/sequencer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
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

	describe('the star glint (#268)', () => {
		/** A mission at `phase` with the intruder `z` metres ahead of a camera at the origin. */
		function at(phase: MissionState['phase'], z: number, x = 0): MissionState {
			const base = createMission();
			return {
				...base,
				phase,
				intruder: {
					position: { x, y: 0, z },
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					visible: true
				}
			} as MissionState;
		}
		function setup(glint: boolean) {
			const scene = new Scene(engine);
			const camera = new FreeCamera('eye', new Vector3(0, 0, 0), scene);
			camera.setTarget(new Vector3(0, 0, 1));
			scene.activeCamera = camera;
			scene.render();
			const view = createMissionView(scene, { glint });
			let fired = 0;
			view.onGlint(() => fired++);
			const frame = (current: MissionState) => {
				scene.render();
				view.update(current, current, 1);
			};
			return { scene, view, frame, fired: () => fired };
		}
		const flight = createMission();

		it('fires once on the edge to contact, and not again that run', () => {
			const { frame, fired } = setup(true);
			frame(flight);
			frame(at('contact', 200));
			frame(at('contact', 200));
			frame(at('chase', 200));
			frame(at('contact', 200));
			expect(fired()).toBe(1);
		});
		it('waits for the first on-screen frame when the intruder is behind the camera', () => {
			const { frame, fired } = setup(true);
			frame(flight);
			frame(at('contact', -200));
			frame(at('contact', 200, 5000));
			expect(fired()).toBe(0);
			frame(at('contact', 200));
			expect(fired()).toBe(1);
		});
		it('fires again after a restart returns the mission to free flight', () => {
			const { frame, fired } = setup(true);
			frame(flight);
			frame(at('contact', 200));
			frame(flight);
			frame(at('contact', 200));
			expect(fired()).toBe(2);
		});
		it('with the toggle off fires nothing and adds nothing to the scene', () => {
			const { scene, frame, fired } = setup(false);
			frame(flight);
			frame(at('contact', 200));
			expect(fired()).toBe(0);
			expect(scene.getMeshByName('Intruder glint')).toBeNull();
		});
	});
});
