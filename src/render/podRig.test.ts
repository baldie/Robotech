import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPodPose, GLAUG_RIG, POD_WALK, podPose, REGULT_RIG } from '../core/foes/podGait';
import { rigPod } from './podRig';

let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => engine.dispose());

/** Each bone's absolute matrix, model space, after posing. */
function absolutes(node: TransformNode): Matrix[] {
	const skeleton = scene.skeletons.find((s) => s.name === `${node.name} legs`)!;
	skeleton.computeAbsoluteMatrices(true);
	return skeleton.bones.map((b) => b.getAbsoluteMatrix().clone());
}

const at = (m: Matrix, p: Vector3) => Vector3.TransformCoordinates(p, m);

describe('podRig look around (#805)', () => {
	for (const [name, rig] of [
		['regult', REGULT_RIG],
		['glaug', GLAUG_RIG]
	] as const) {
		it(`${name}: the body turns on its hips while its legs stand where they are`, () => {
			const node = new TransformNode(name, scene);
			const view = rigPod(scene, node, [], rig);
			const pose = podPose(rig, POD_WALK, true, 3, 6, 9, createPodPose());
			view.pose(pose, 0);
			const still = absolutes(node);
			view.pose(pose, 0.6);
			const turned = absolutes(node);
			// The legs: each part's every point exactly where it was.
			const probe = [new Vector3(0, 0, 0), new Vector3(1.5, -2, 0.7), new Vector3(-2, 1, -1)];
			for (let i = 1; i < 7; i++)
				for (const p of probe)
					expect(Vector3.Distance(at(still[i]!, p), at(turned[i]!, p))).toBeLessThan(1e-4);
			// The body: its front swung toward its right (+x), its hips' height held.
			const front = new Vector3(0, 12, 5);
			const swung = at(turned[0]!, front);
			const was = at(still[0]!, front);
			expect(swung.x).toBeGreaterThan(was.x + 1);
			expect(swung.y).toBeCloseTo(was.y, 4);
		});
	}

	it('back in line when posed with no turn', () => {
		const node = new TransformNode('back', scene);
		const view = rigPod(scene, node, [], REGULT_RIG);
		const pose = podPose(REGULT_RIG, POD_WALK, true, 3, 6, 9, createPodPose());
		view.pose(pose, 0);
		const still = absolutes(node);
		view.pose(pose, -0.5);
		view.pose(pose, 0);
		const back = absolutes(node);
		for (let i = 0; i < 7; i++)
			for (let k = 0; k < 16; k++) expect(back[i]!.m[k]).toBeCloseTo(still[i]!.m[k]!, 5);
	});
});

it('rolls the body alone about its line of sight, including alongside a pitch and gaze (#2116)', () => {
	const node = new TransformNode('curious', scene);
	const view = rigPod(scene, node, [], REGULT_RIG);
	const pose = createPodPose();
	view.pose(pose, 0.6, -0.15);
	const level = absolutes(node);
	view.pose(pose, 0.6, -0.15, 0.21);
	const tilted = absolutes(node);
	expect(
		Vector3.Distance(at(level[0]!, new Vector3(0, 15, 0)), at(tilted[0]!, new Vector3(0, 15, 0)))
	).toBeGreaterThan(0.5);
	for (let i = 1; i < 7; i++)
		for (let k = 0; k < 16; k++) expect(tilted[i]!.m[k]).toBeCloseTo(level[i]!.m[k]!, 4);
	view.pose(pose, 0.6, -0.15);
	const back = absolutes(node);
	for (let i = 0; i < 7; i++)
		for (let k = 0; k < 16; k++) expect(back[i]!.m[k]).toBeCloseTo(level[i]!.m[k]!, 4);
});
