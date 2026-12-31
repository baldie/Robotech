// The Earth rider's smudges on foot (#4072): on their suit alone, from the
// moment the model is in, and never on the SDF-1's pilot, who has no such health.
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, expect, it, vi } from 'vitest';
import type { PilotModel } from '../../core/onfoot/pilotModel';
import { CITY_LOOK } from './looks';
import { createPilotView } from './pilotView';
import { smudgesAt, smudgesOn } from './riderSmudges';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => {
		const container = new AssetContainer(scene);
		const top = new Mesh('__root__', scene);
		const part = CreateBox('suit part', { size: 1 }, scene);
		const n = part.getTotalVertices() * 4;
		part.setVerticesData('matricesIndices', new Array<number>(n).fill(0), false, 4);
		const weights = Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 1 : 0));
		part.setVerticesData('matricesWeights', weights, false, 4);
		part.material = new StandardMaterial('suit', scene);
		part.parent = top;
		for (const mesh of [top, part]) {
			scene.removeMesh(mesh);
			container.meshes.push(mesh);
		}
		return container;
	}
}));

const engine = new NullEngine();
const scene = new Scene(engine);
afterAll(() => engine.dispose());

const suitOf = async (model: PilotModel, harm: number) => {
	const view = createPilotView(scene, CITY_LOOK, model);
	// Hurt before the model is in: it comes in wearing it.
	view.hurt(harm);
	await view.ready;
	return { view, worn: () => smudgesOn(view.materials.get('body')!) };
};

it('marks the Earth rider’s suit by their hurt, and cleans it as they mend (#4072)', async () => {
	const { view, worn } = await suitOf('cvr3', 0.7);
	expect(worn()).toEqual(smudgesAt(0.7));
	expect(worn()!.red).toBeGreaterThan(0);
	view.hurt(0.2);
	expect(worn()).toEqual(smudgesAt(0.2));
	view.hurt(0);
	expect(worn()).toEqual({ brown: 0, red: 0 });
	view.dispose();
	const { view: other, worn: none } = await suitOf('trellis', 0.7);
	expect(none()).toBeNull();
	other.dispose();
});
