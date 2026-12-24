import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOE_LOOKS } from '../core/foes/pods';
import { PROP_BANDS } from './city/kitView';
import { CEL_BANDS, celVertex, foeCelMaterial, inkFoeMeshes, warmFoePaints } from './foeCel';
import { precompile } from './precompile';
import { loadPodModel } from './foeModels';
import { rigPod } from './podRig';

/** A small figure with no normals, as the kit bakes them: two triangles sharing an edge. */
function figure(name: string, scene: Scene): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0.5];
	data.indices = [0, 1, 2, 2, 1, 3];
	data.colors = [1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0];
	data.applyToMesh(mesh, false);
	return mesh;
}

// The sd_macross kit: a loader root over one figure per kit item, as the real glb.
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene): Promise<AssetContainer> => {
		const { AssetContainer } = await import('@babylonjs/core/assetContainer');
		const { FOE_LOOKS: looks } = await import('../core/foes/pods');
		const container = new AssetContainer(scene);
		const root = new Mesh('__root__', scene);
		scene.removeMesh(root);
		container.meshes.push(root);
		for (const look of Object.values(looks)) {
			if (look.source.kind !== 'kit') continue;
			const mesh = figure(look.source.item, scene);
			scene.removeMesh(mesh);
			mesh.parent = root;
			container.meshes.push(mesh);
		}
		return container;
	}
}));

let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => engine.dispose());

const kitLooks = Object.entries(FOE_LOOKS).filter(([, look]) => look.source.kind === 'kit');

describe('foe cel bands (#1323)', () => {
	it('the city prop shader, skinned', () => {
		const source = celVertex();
		expect(source).toContain('#include<bonesDeclaration>');
		// The bones after the instance world, so they turn finalWorld.
		expect(source.indexOf('#include<bonesVertex>')).toBeGreaterThan(
			source.indexOf('#include<instancesVertex>')
		);
		expect(source.indexOf('#include<bonesVertex>')).toBeLessThan(source.indexOf('finalWorld[3]'));
	});

	it("the props' bands", () => {
		expect(CEL_BANDS).toEqual(PROP_BANDS);
	});

	it('inks a figure as a city kit: un-indexed, normals and barycentrics', () => {
		const mesh = figure('f', scene);
		inkFoeMeshes([mesh]);
		expect(mesh.getTotalVertices()).toBe(6);
		expect(mesh.getVerticesData('normal')?.length).toBe(18);
		expect(mesh.getVerticesData('bary')?.length).toBe(18);
		expect(mesh.getVerticesData('color')?.length).toBe(24);
		// Once per geometry.
		inkFoeMeshes([mesh]);
		expect(mesh.getTotalVertices()).toBe(6);
	});

	it('covers every intruder on the pods kit', () => {
		expect(kitLooks.length).toBeGreaterThan(0);
	});

	for (const [id, look] of kitLooks) {
		if (look.source.kind !== 'kit') continue;
		const item = look.source.item;
		it(`${id}: Cel bands dresses it in the cel shader, and its legs still rig`, async () => {
			const node = new TransformNode(id, scene);
			const meshes = await loadPodModel(scene, item, node);
			const drawn = meshes.filter((m) => m.getTotalVertices() > 0);
			expect(drawn.length).toBeGreaterThan(0);
			for (const mesh of drawn) {
				expect(mesh.material?.name).toBe('Foe cel');
				expect(mesh.isVerticesDataPresent('bary')).toBe(true);
			}
			if (look.rig) {
				rigPod(scene, node, meshes, look.rig);
				for (const mesh of drawn) {
					expect(mesh.skeleton).toBeTruthy();
					expect(mesh.material?.name).toBe('Foe cel');
				}
			}
		});
	}
});

describe('the first of a foe compiles nothing in play (#3026)', () => {
	const compiled = () =>
		Object.keys(
			(engine as unknown as { _compiledEffects: Record<string, unknown> })._compiledEffects
		);
	/** The programs the first `id` takes, its model come in and rigged, in `paint`. */
	async function firstOf(id: 'regult' | 'miriya', paint: 'plain' | 'ace', warm: boolean) {
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
		if (warm) warmFoePaints(scene);
		// The card's readiness pass (render/biomeReady).
		precompile(scene);
		await scene.whenReadyAsync();
		scene.render();
		const before = new Set(compiled());
		const look = FOE_LOOKS[id];
		if (look.source.kind !== 'kit') throw new Error(`${id} is not a kit's`);
		const node = new TransformNode(id, scene);
		const meshes = await loadPodModel(scene, look.source.item, node, look.source.kit);
		rigPod(scene, node, meshes, look.rig!);
		for (const mesh of meshes.filter((m) => m.getTotalVertices() > 0)) {
			mesh.material = foeCelMaterial(scene, null, undefined, paint);
			mesh.isReady(true);
		}
		vi.restoreAllMocks();
		return compiled().filter((k) => !before.has(k)).length;
	}

	it('the ace, in its blue', async () => {
		expect(await firstOf('miriya', 'ace', true)).toBe(0);
	});
	it('a pod, in the plain paint', async () => {
		expect(await firstOf('regult', 'plain', true)).toBe(0);
	});
	it('each compiled one before, on its first frame', async () => {
		expect(await firstOf('miriya', 'ace', false)).toBe(1);
	});
});
