import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { createScene } from './scene';
import { createMission } from '../core/mission/sequencer';
import { BACKDROP_GROUP, WORLD_GROUP } from './groups';

/**
 * The join between `storeBoneMatricesInTexture` and the code that has to call
 * it.
 *
 * The module is tested on its own, and it would stay green if `createScene`
 * stopped calling it. That is the failure this file exists to catch:
 * `src/render/scene.ts` is the file `codex/flight-core` rewrites, that one line
 * is among the easiest things in it to lose, and the only symptom in the game
 * would be a mech that never appears on a minimum-spec device. Checked by
 * deleting the call: the test below fails.
 *
 * The other half of the pair, `removeCdnDependencies`, is called from
 * `src/main.ts` — see `src/main.test.ts` for why that one is pinned on source
 * text instead.
 */
// NullEngine has neither a GPU cube texture nor a browser asset transport.
vi.mock('./environment', () => ({ neutralEnvironment: () => null, environmentCube: () => null }));
vi.mock('./sky/cube', () => ({ bakeCube: () => ({ isReady: () => true }) }));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	ImportMeshAsync: async (url: string, scene: Scene) => ({ meshes: [new Mesh(url, scene)] })
}));
let engine: NullEngine;

beforeEach(() => {
	engine = new NullEngine();
});

afterEach(() => {
	engine.dispose();
});

describe('createScene', () => {
	it('configures a skeleton that arrives after the scene is built', async () => {
		const game = await createScene(engine);

		// Switched off before the scene is told about it, so this holds whether
		// Babylon notifies synchronously or - as it does today - a macrotask later.
		const loose = new Skeleton('rig', 'rig', new Scene(engine));
		loose.useTextureToStoreBoneMatrices = false;
		game.scene.addSkeleton(loose);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(loose.useTextureToStoreBoneMatrices).toBe(true);

		game.dispose();
	});

	it('builds, steps and renders the flight scene while doing it', async () => {
		const game = await createScene(engine);

		// Without this, the two tests above could pass against a scene that threw
		// halfway through being built. This is the evidence that what they are
		// asserting about is the scene the game actually runs.
		expect(game.scene.meshes.map((mesh) => mesh.name)).toEqual(
			expect.arrayContaining([
				'/assets/vermillion/slice/scene.gltf',
				'/assets/sdf1/slice/scene.gltf',
				'Breach',
				'stars'
			])
		);
		expect(game.scene.activeCamera?.name).toBe('chase');
		const pose = {
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 120
		};
		game.render(pose, {
			eye: { x: 0, y: 8, z: -32 },
			target: pose.position,
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: pose.orientation
		});

		game.dispose();
	});

	it('reports the load finished even when the server never sends a size', async () => {
		// The mocked loader sends no progress events at all, like a response
		// without Content-Length: the bar must still reach the end (#69).
		const seen: number[] = [];
		const game = await createScene(engine, (fraction) => seen.push(fraction));
		expect(seen.length).toBeGreaterThan(0);
		expect(seen[seen.length - 1]).toBe(1);
		game.dispose();
	});

	it('draws the backdrop in its own group under the world, so it never covers the ship (#68 review)', async () => {
		const game = await createScene(engine);
		// The intruder loads after the first frame: the world group must catch it too.
		const idle = createMission();
		game.mission.update(idle, idle, 0);
		await game.mission.loaded;
		const backdrop = /^(stars|backdrop|battle )/;
		const meshes = game.scene.meshes;
		expect(meshes.filter((m) => backdrop.test(m.name)).length).toBeGreaterThanOrEqual(3);
		for (const mesh of meshes) {
			expect([mesh.name, mesh.renderingGroupId]).toEqual([
				mesh.name,
				backdrop.test(mesh.name) ? BACKDROP_GROUP : WORLD_GROUP
			]);
		}
		expect(BACKDROP_GROUP).toBeLessThan(WORLD_GROUP);
		// Babylon clears depth before each group: the world never tests against the sky.
		const clear = game.scene.getAutoClearDepthStencilSetup(WORLD_GROUP);
		expect(clear.autoClear && clear.depth).toBe(true);
		game.dispose();
	});

	it('loads the intruder after the first frame, not before it', async () => {
		const game = await createScene(engine);
		const names = () => game.scene.meshes.map((mesh) => mesh.name);
		expect(names()).not.toContain('/assets/meltrandi/slice/scene.gltf');
		const idle = createMission();
		game.mission.update(idle, idle, 0);
		await game.mission.loaded;
		expect(names()).toContain('/assets/meltrandi/slice/scene.gltf');
		game.dispose();
	});
});
