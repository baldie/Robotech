// One foe, one model (#2010). David saw two foe models in one spot in an
// Endless wave: the boss (Miriya, leading every wave since #1984) and the
// power armour drawn on the same pivot. The lead's pivot wears one dress at a
// time (mission.ts `wear`), but the power armour's dress is the pivot's own
// `align` node: made for an escort while the lead wore something else, it was
// never hidden, so the lead drew both. Here every lead model meets every
// escort model, and the lead's pivot shows only what it wears.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOE_LOOKS, PODS, intruderModel, type FoeModelId } from '../core/foes/pods';
import { createMissionView } from './mission';

// The power armour's model: a root with one part, as the glTF loader gives it.
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	ImportMeshAsync: async (url: string, scene: Scene) => {
		const root = new Mesh(url, scene);
		const part = CreateBox('queadluun part', {}, scene);
		part.material = new StandardMaterial('queadluun skin', scene);
		part.parent = root;
		return { meshes: [root, part] };
	}
}));
// A pod's model: one part under its node, as loadPodModel hangs a kit item.
vi.mock('./foeModels', () => ({
	loadPodModel: async (scene: Scene, item: string, parent: TransformNode) => {
		const part = CreateBox(`${item} part`, { size: 4 }, scene);
		part.material = new StandardMaterial(`${item} skin`, scene);
		part.parent = parent;
		return [part];
	}
}));

const KINDS = Object.keys(FOE_LOOKS) as FoeModelId[];
const still = { x: 0, y: 0, z: 0, w: 1 };
const at = (x: number) => ({ x, y: 20, z: 0 });

/** The name the mocks give a model's part. */
function partOf(id: FoeModelId): string {
	const source = FOE_LOOKS[id].source;
	return source.kind === 'craft' ? 'queadluun part' : `${source.item} part`;
}

/** The models a node draws this frame: its enabled parts with geometry, by name. */
function drawn(node: TransformNode): string[] {
	return node
		.getChildMeshes(false)
		.filter((m) => m.isEnabled() && m.getTotalVertices() > 0)
		.map((m) => m.name.replace(/^(Clone of |.*?\.)+/, '').replace(/^.*?(\w+ part)$/, '$1'));
}

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
	vi.spyOn(ShaderMaterial.prototype, 'forceCompilationAsync').mockResolvedValue(undefined);
});
afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

describe('each foe draws one model (#2010)', () => {
	for (const lead of KINDS)
		for (const escort of KINDS.filter((k) => k !== lead))
			it(`a lead in ${lead} stays only ${lead} once an escort first wears ${escort}`, async () => {
				const scene = new Scene(engine);
				scene.activeCamera = new FreeCamera('eye', new Vector3(0, 20, -100), scene);
				const view = createMissionView(scene, { pods: PODS, podWalk: true });
				const leadLook = { model: lead } as never;
				const escortLook = { model: escort } as never;
				const frame = (withEscort: boolean) => {
					view.lead(at(0), at(0), still, 1, false, leadLook);
					view.escorts(
						withEscort
							? [
									{
										before: at(30),
										now: at(30),
										orientation: still,
										moving: false,
										look: escortLook
									} as never
								]
							: [],
						1
					);
					scene.render();
				};
				// The lead on its own first, frame after frame as main.ts draws it, till it wears its model.
				await vi.waitFor(
					() => {
						frame(false);
						expect(drawn(view.intruder)).toContain(partOf(lead));
					},
					{ timeout: 10_000, interval: 5 }
				);
				// Then an escort in a model nobody has worn yet joins the wave.
				await vi.waitFor(
					() => {
						frame(true);
						const pivot = scene.getTransformNodeByName('Escort pivot 0')!;
						expect(drawn(pivot)).toEqual([partOf(escort)]);
					},
					{ timeout: 10_000, interval: 5 }
				);
				frame(true);
				expect(drawn(view.intruder)).toEqual([partOf(lead)]);
			});
});

describe('the space chase undoes the city pose (#3944)', () => {
	it('a pod posed in the city flies rigid again once back in space', async () => {
		const scene = new Scene(engine);
		scene.activeCamera = new FreeCamera('eye', new Vector3(0, 20, -100), scene);
		const view = createMissionView(scene, { pods: PODS, podWalk: true });
		const model = intruderModel(PODS);
		const walking = { model, walking: true, lift: 3, roll: 0.4 } as never;
		const space = {
			phase: 'chase',
			travelled: 0,
			intruder: { position: at(0), orientation: still, visible: true }
		} as never;
		const hang = () => {
			const part = scene.getMeshByName(partOf(model))!;
			return part.parent as TransformNode;
		};
		scene.render();
		const frame = (look?: unknown) => {
			if (look) view.lead(at(0), at(0), still, 1, false, look as never);
			else view.update(space, space, 1);
			scene.render();
		};
		await vi.waitFor(
			() => {
				frame();
				expect(scene.getMeshByName(partOf(model))).toBeTruthy();
			},
			{ timeout: 10_000, interval: 5 }
		);
		frame();
		const rest = { y: hang().position.y, roll: hang().rotation.z };
		frame(walking);
		frame();
		expect(hang().position.y).toBe(rest.y);
		expect(hang().rotation.z).toBe(rest.roll);
	});
});
