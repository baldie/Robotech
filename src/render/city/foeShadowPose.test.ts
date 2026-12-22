// A standing pod looking around redraws its shadow (#1666): look-around (#805)
// and mien (#1394) turn only its bones, so its world matrix holds still, and
// the city's sun cascades must still see its new pose in what they compare
// (shadowRefresh.ts MapState), as shadowRig.ts gathers a foe caster.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPodPose, REGULT_RIG } from '../../core/foes/podGait';
import { addFoeCaster } from '../casters';
import { rigPod } from '../podRig';
import { gatherFoeCasters } from './foeCasters';
import { MapState, type Drawn } from './shadowRefresh';
import { cascadesFor, lightMatrix } from './shadowMath';
import { CITY_LOOK } from './looks';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

describe('a standing pod looking around redraws its shadow (#1666)', () => {
	it('a gaze or a nod alone changes what the cascade compares', () => {
		const node = new TransformNode('regult', scene);
		node.position.set(10, 0, 20);
		const part = CreateBox('regult part', { width: 4, height: 8, depth: 4 }, scene);
		part.position.y = 4;
		part.bakeCurrentTransformIntoVertices();
		part.parent = node;
		const rig = rigPod(scene, node, [part], REGULT_RIG);
		addFoeCaster(scene, [part]);
		const pose = createPodPose();
		rig.pose(pose, 0, 0);

		const focus = { x: 0, y: 0, z: 0 };
		const matrix = new Float32Array(16);
		lightMatrix(matrix, CITY_LOOK.key, [0, 0, 0], cascadesFor(false, true)[0]!);
		const state = new MapState();
		// As shadowRig.ts's gather: each foe caster with its world matrix.
		const drawn = (): Drawn[] =>
			gatherFoeCasters(scene, focus, 1e9, []).map((mesh) => ({
				mesh,
				world: mesh.computeWorldMatrix().m
			}));
		expect(drawn().map((d) => d.mesh)).toEqual([part]);
		expect(state.changed(matrix, 0, drawn())).toBe(true);
		expect(state.changed(matrix, 0, drawn())).toBe(false);

		// The calm sweep: the body turns, the root and the hang node stay put.
		const world = [...part.computeWorldMatrix(true).m];
		rig.pose(pose, 0.3, 0);
		expect([...part.computeWorldMatrix(true).m]).toEqual(world);
		expect(state.changed(matrix, 0, drawn())).toBe(true);
		expect(state.changed(matrix, 0, drawn())).toBe(false);

		// A nod up.
		rig.pose(pose, 0.3, 0.3);
		expect(state.changed(matrix, 0, drawn())).toBe(true);
		expect(state.changed(matrix, 0, drawn())).toBe(false);
	});
});
