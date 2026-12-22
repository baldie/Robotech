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
import { createExhaust } from './exhaust';
import { BURNER } from '../core/exhaust/plume';
import { FOOT_JETS } from '../core/exhaust/footJets';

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
		// The cel shader every intruder wears (#1485) is a ShaderMaterial, which gets no
		// effect on a NullEngine (isReadyForSubMesh stays false), so a real compile never
		// settles here. The call is recorded and answered at once.
		const compile = vi
			.spyOn(Material.prototype, 'forceCompilationAsync')
			.mockResolvedValue(undefined);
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
		function setup() {
			const scene = new Scene(engine);
			const camera = new FreeCamera('eye', new Vector3(0, 0, 0), scene);
			camera.setTarget(new Vector3(0, 0, 1));
			scene.activeCamera = camera;
			scene.render();
			const view = createMissionView(scene);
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
			const { frame, fired } = setup();
			frame(flight);
			frame(at('contact', 200));
			frame(at('contact', 200));
			frame(at('chase', 200));
			frame(at('contact', 200));
			expect(fired()).toBe(1);
		});
		it('waits for the first on-screen frame when the intruder is behind the camera', () => {
			const { frame, fired } = setup();
			frame(flight);
			frame(at('contact', -200));
			frame(at('contact', 200, 5000));
			expect(fired()).toBe(0);
			frame(at('contact', 200));
			expect(fired()).toBe(1);
		});
		it('fires again after a restart returns the mission to free flight', () => {
			const { frame, fired } = setup();
			frame(flight);
			frame(at('contact', 200));
			frame(flight);
			frame(at('contact', 200));
			expect(fired()).toBe(2);
		});
	});

	describe('the foot jets (#785)', () => {
		const still = { x: 0, y: 0, z: 0, w: 1 };
		function setup(footJets = true) {
			const scene = new Scene(engine);
			vi.spyOn(engine, 'getDeltaTime').mockReturnValue(1000);
			const exhaust = createExhaust(scene, BURNER);
			const view = createMissionView(scene, { exhaust, footJets, pods: null });
			const intruder = exhaust.burners[0]!;
			/** Leads the intruder from `from` to `to` metres up, for a frame. */
			const lead = (from: number, to: number) =>
				view.lead({ x: 0, y: from, z: 0 }, { x: 0, y: to, z: 0 }, still, 1, false);
			return { view, exhaust, intruder, lead };
		}
		const high = FOOT_JETS.liftedAbove + 30;

		it('lights the feet of a hovering intruder well off the ground', () => {
			const { intruder, lead } = setup();
			lead(high, high);
			expect(intruder.feet).toBeCloseTo(FOOT_JETS.hover, 2);
		});

		it('burns them harder climbing than dropping', () => {
			const { intruder, lead } = setup();
			lead(high, high + 0.2);
			const climbing = intruder.feet;
			lead(high, high - 0.2);
			expect(intruder.feet).toBeLessThan(climbing);
		});

		it('puts them out near the street', () => {
			const { intruder, lead } = setup();
			lead(high, high);
			lead(FOOT_JETS.groundedBelow - 2, FOOT_JETS.groundedBelow - 2);
			expect(intruder.feet).toBeCloseTo(0, 2);
		});

		it('lights an escort’s feet too', () => {
			const { view, exhaust } = setup();
			view.escorts(
				[
					{
						before: { x: 0, y: high, z: 0 },
						now: { x: 0, y: high, z: 0 },
						orientation: still,
						moving: false
					}
				],
				1
			);
			const escort = exhaust.burners[1]!;
			expect(escort.mesh.name).toBe('Escort 0 afterburners');
			expect(escort.feet).toBeCloseTo(FOOT_JETS.hover, 2);
		});

		it('with ?footjets=off, leaves the soles on the main thrust, as before', () => {
			const { intruder, lead } = setup(false);
			lead(FOOT_JETS.groundedBelow - 2, FOOT_JETS.groundedBelow - 2);
			expect(intruder.feet).toBe(intruder.thrust);
			expect(intruder.thrust).toBeGreaterThan(0);
		});
	});
});
