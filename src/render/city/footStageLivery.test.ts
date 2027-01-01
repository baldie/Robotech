// The local pilot's helmet stripe changes colour on the stage it is already on
// (#4430): seated again in another colour, the stage was made with the old one
// and had no way to change it.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import { NO_STREAM } from '../../core/city/stream';
import { liveryShift, type Livery } from '../../core/livery/livery';
import { PILOT } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import { createFootStage } from './footStage';
import { CITY_LOOK } from './looks';

/** A skinned pilot as the glTF loader gives it: a root and one weighted part. */
function fakePilot(scene: Scene): AssetContainer {
	const container = new AssetContainer(scene);
	const top = new Mesh('__root__', scene);
	const part = CreateBox('suit part', { size: 1 }, scene);
	const n = part.getTotalVertices();
	part.setVerticesData('matricesIndices', new Array<number>(n * 4).fill(0), false, 4);
	part.setVerticesData(
		'matricesWeights',
		Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
		false,
		4
	);
	part.material = new StandardMaterial('suit', scene);
	part.parent = top;
	for (const mesh of [top, part]) {
		scene.removeMesh(mesh);
		container.meshes.push(mesh);
	}
	return container;
}

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => fakePilot(scene)
}));

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, 0), scene);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

const layout = macrossCity(5);
function stageIn(livery: Livery) {
	const world = createFootWorld(layout, cityProxies(layout), { stream: NO_STREAM });
	const city = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
	return createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { stream: false, livery });
}

/** The drawn pilot's own materials, once its model is in. */
async function suit(): Promise<ShaderMaterial[]> {
	const worn = () =>
		scene.meshes
			.filter((m) => m.name.startsWith('Pilot ') && m.name !== 'Pilot contact shadow')
			.map((m) => m.material as ShaderMaterial);
	await vi.waitFor(() => expect(worn().length).toBeGreaterThan(0));
	return worn();
}

/** Whether the stripe is recoloured at all, and how far round the hues (a fraction of a turn). */
function stripe(m: ShaderMaterial): { on: boolean; shift: number } {
	const raw = m as unknown as { options: { defines: string[] }; _floats: Record<string, number> };
	const on = raw.options.defines.filter((d) => /\bLIVERY\b/.test(d)).length;
	expect(on).toBeLessThanOrEqual(1);
	return { on: on > 0, shift: on ? raw._floats['liveryShift']! : 0 };
}

describe("the stage changes its pilot's helmet stripe (#4430)", () => {
	it.each<[Livery, Livery]>([
		['blue', 'green'],
		['red', 'blue'],
		['blue', 'red'],
		['blue', { hue: 180 }]
	])('from %j to %j, on the pilot already drawn', async (from, to) => {
		const stage = stageIn(from);
		const before = await suit();
		for (const m of before) expect(stripe(m).shift).toBeCloseTo(liveryShift(from) / 360, 9);
		stage.wear(to);
		const after = await suit();
		const same = after.length === before.length && after.every((m, i) => m === before[i]);
		expect(same, 'the same pilot, not another').toBe(true);
		for (const m of after) {
			expect(stripe(m).on).toBe(to !== 'red');
			expect(stripe(m).shift).toBeCloseTo(liveryShift(to) / 360, 9);
		}
		stage.dispose();
	});

	it('before the model is in, it comes in wearing the new one', async () => {
		const stage = stageIn('blue');
		stage.wear('green');
		for (const m of await suit())
			expect(stripe(m).shift).toBeCloseTo(liveryShift('green') / 360, 9);
		stage.dispose();
	});
});
