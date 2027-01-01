/**
 * The other players' Veritech is in, and drawn, before the join's card lifts
 * (#3010). It was fetched only once the city was ready, so it landed with the
 * player already flying, and the first other player drawn compiled its twenty
 * shaders in the air: two frozen frames, seconds long on a desktop.
 */
import { readFileSync } from 'node:fs';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORLD_GROUP } from '../groups';
import { loadRemoteCraft } from './remoteCraftModel';

let fetched: string[] = [];
let fails = false;

function veritech(scene: Scene): AssetContainer {
	const container = new AssetContainer(scene);
	const root = new TransformNode('__root__', scene);
	const hull = MeshBuilder.CreateBox('hull', {}, scene);
	hull.parent = root;
	const paint = new PBRMaterial('paint', scene);
	hull.material = paint;
	container.transformNodes.push(root);
	container.rootNodes.push(root);
	container.meshes.push(hull);
	container.materials.push(paint);
	container.removeAllFromScene();
	return container;
}

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (url: string, scene: Scene) => {
		fetched.push(url);
		if (fails) throw new Error('404');
		return veritech(scene);
	}
}));

let scene: Scene;
beforeEach(() => {
	fetched = [];
	fails = false;
	scene = new Scene(new NullEngine());
});
afterEach(() => scene.dispose());

const hulls = () => scene.meshes.filter((m) => m.name.endsWith('hull'));

/** Settled within a few turns of the event loop, or not. */
const settles = (p: Promise<unknown>) =>
	Promise.race([
		p.then(
			() => true,
			() => true
		),
		new Promise<boolean>((r) => setTimeout(() => r(false), 50))
	]);

describe("the other players' Veritech behind the join's card (#3010)", () => {
	it('is in the scene to be drawn once warmed, dressed and shaded as another player is', async () => {
		const shaded: AbstractMesh[] = [];
		const model = loadRemoteCraft(scene, (meshes) => shaded.push(...meshes));
		expect(fetched, 'asked for at once').toHaveLength(1);
		expect(await settles(model.warmed)).toBe(true);
		const [hull] = hulls();
		expect(hull, 'nothing for the warm frames to draw').toBeDefined();
		expect(hull!.isEnabled()).toBe(true);
		expect(hull!.renderingGroupId).toBe(WORLD_GROUP);
		expect(shaded).toContain(hull);
		// A clone in a seat's colour, in the cel bands: the shader another player's craft asks for.
		expect(hull!.material!.name).toMatch(/^paint #/);
		expect(hull!.material!.pluginManager?.getPlugin('CraftCel')).toBeTruthy();
	});

	it('is put out of sight after, but kept: its shaders would go with it', async () => {
		const model = loadRemoteCraft(scene);
		await settles(model.warmed);
		model.rest();
		expect(hulls()).toHaveLength(1);
		expect(hulls()[0]!.isEnabled()).toBe(false);
		expect(hulls()[0]!.isDisposed()).toBe(false);
	});

	it('put away before it has landed, it never shows', async () => {
		const model = loadRemoteCraft(scene);
		model.rest();
		await settles(model.warmed);
		expect(await settles(model.container)).toBe(true);
		expect(hulls().filter((m) => m.isEnabled())).toEqual([]);
	});

	it('a model that will not load holds up nothing, and still says so to whoever draws it', async () => {
		fails = true;
		const model = loadRemoteCraft(scene);
		expect(await settles(model.warmed)).toBe(true);
		await expect(
			Promise.race([model.container, new Promise((r) => setTimeout(r, 50))])
		).rejects.toThrow('404');
		model.rest();
	});
});

describe('which craft the others fly (#4342)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it.each([
		['', 'new-veritech'],
		['?world=abc', 'new-veritech'],
		['?newveritech=off', 'vermillion']
	])(
		'with the link "%s" is %s, in its light form, and the only one fetched',
		async (search, id) => {
			vi.stubGlobal('location', { search });
			await settles(loadRemoteCraft(scene).warmed);
			expect(fetched).toEqual([`/assets/${id}/battloid-lite/scene.gltf`]);
		}
	);
});

describe('the join waits for it (#3010)', () => {
	const main = readFileSync('src/main.ts', 'utf8');
	const join = main.slice(
		main.indexOf('void enterBehind('),
		main.indexOf('drawn: () => firstFrames')
	);

	it('loads it, and swaps in the own Veritech, before the world is entered', () => {
		const before = join.slice(0, join.indexOf('enter: async'));
		expect(before).toMatch(/loadRemoteCraft\(/);
		expect(before).toMatch(/guardian\.swap\(\)/);
		expect(before).toMatch(/awaitBiome\(true, \{/);
	});
});
