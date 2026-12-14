// Experimental > Intruder shading (#1419): Smooth, Flat facets or Cel bands,
// on every intruder kind. The pods' kit (the Regult, the Glaug) comes in as the
// real glb does (a loader root over one normal-less figure per item); the
// Queadluun-Rau (the boss, the craft's own model) as its glTF does: its own
// normals and tangents, spare uv sets and one painted colour map.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../core/experiments';
import { FOE_LOOKS, type FoeModelId } from '../core/foes/pods';
import { isFoeCel } from './foeCel';
import { loadPodModel } from './foeModels';
import { pickFoeShade, shadeFoes, type FoeShade } from './foeShade';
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

/** The Queadluun-Rau's shape as loaded: normals, tangents, four uv sets, a PBR material over its paint. */
function craftModel(): Mesh[] {
	const mesh = new Mesh('Queadluun-Rau', scene);
	const data = new VertexData();
	data.positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0.5];
	data.indices = [0, 1, 2, 2, 1, 3];
	data.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
	data.tangents = [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1];
	data.uvs = [0, 0, 1, 0, 0, 1, 1, 1];
	data.uvs2 = [0, 0, 1, 0, 0, 1, 1, 1];
	data.applyToMesh(mesh, false);
	const material = new PBRMaterial('material_0', scene);
	material.albedoTexture = RawTexture.CreateRGBATexture(
		new Uint8Array([200, 40, 40, 255]),
		1,
		1,
		scene,
		false
	);
	mesh.material = material;
	return [mesh];
}

/** One intruder kind's meshes, loaded the way render/mission does, then shaded as it does. */
async function dress(id: FoeModelId, shade: FoeShade): Promise<AbstractMesh[]> {
	const look = FOE_LOOKS[id];
	const meshes =
		look.source.kind === 'kit'
			? await loadPodModel(scene, look.source.item, new TransformNode(id, scene), shade)
			: craftModel();
	shadeFoes(scene, meshes, shade);
	return meshes.filter((m) => m.getTotalVertices() > 0);
}

const ids = Object.keys(FOE_LOOKS) as FoeModelId[];

describe('Intruder shading (#1419)', () => {
	it('is one Experimental choice: Smooth first (today), Flat facets, Cel bands like the city', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'foeshade');
		expect(entry?.kind).toBe('choice');
		expect(entry?.label).toBe('Intruder shading');
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'flat', 'cel']);
		expect(entry?.options.map((o) => o.label)).toEqual([
			'Smooth',
			'Flat facets',
			'Cel bands like the city'
		]);
		expect(EXPERIMENTS.some((e) => e.param === 'podshade')).toBe(false);
	});

	it('a stored pick boots as the word the renderer reads', () => {
		expect(pickFoeShade(experimentSearch('', {}))).toBe('smooth');
		expect(pickFoeShade(experimentSearch('', { foeshade: 'flat' }))).toBe('flat');
		expect(pickFoeShade(experimentSearch('', { foeshade: 'cel' }))).toBe('cel');
	});

	it('covers every intruder kind: the pods kit and the craft model (the boss)', () => {
		const kinds = new Set(ids.map((id) => FOE_LOOKS[id].source.kind));
		expect([...kinds].sort()).toEqual(['craft', 'kit']);
	});

	for (const id of ids) {
		it(`${id}: Smooth leaves it with normals and its own material`, async () => {
			for (const mesh of await dress(id, 'smooth')) {
				expect(mesh.isVerticesDataPresent('normal')).toBe(true);
				expect(isFoeCel(mesh.material)).toBe(false);
				expect(mesh.isVerticesDataPresent('bary')).toBe(false);
			}
		});

		it(`${id}: Flat facets leaves the normals off`, async () => {
			const meshes = await dress(id, 'flat');
			expect(meshes.length).toBeGreaterThan(0);
			for (const mesh of meshes) {
				expect(mesh.isVerticesDataPresent('normal')).toBe(false);
				expect(mesh.isVerticesDataPresent('tangent')).toBe(false);
				expect(isFoeCel(mesh.material)).toBe(false);
			}
		});

		it(`${id}: Cel bands dresses it in the city's inked shader`, async () => {
			const meshes = await dress(id, 'cel');
			expect(meshes.length).toBeGreaterThan(0);
			for (const mesh of meshes) {
				expect(isFoeCel(mesh.material)).toBe(true);
				const n = mesh.getTotalVertices();
				expect(mesh.getVerticesData('bary')?.length).toBe(n * 3);
				expect(mesh.getVerticesData('normal')?.length).toBe(n * 3);
				// Nothing left at the old vertex count (tangents, spare uv sets).
				for (const kind of (mesh as Mesh).getVerticesDataKinds()) {
					const stride = mesh.getVertexBuffer(kind)!.getSize();
					expect(mesh.getVerticesData(kind)!.length, kind).toBe(n * stride);
				}
			}
		});
	}

	it('Cel keeps the boss its own paint, and the pods their white map', async () => {
		const meshes = craftModel();
		const paint = (meshes[0]!.material as PBRMaterial).albedoTexture;
		shadeFoes(scene, meshes, 'cel');
		const boss = meshes[0]!.material as ShaderMaterial;
		expect(isFoeCel(boss)).toBe(true);
		expect(boss.getActiveTextures()).toContain(paint);
		const kitId = ids.find((id) => FOE_LOOKS[id].source.kind === 'kit')!;
		const [pod] = await dress(kitId, 'cel');
		expect(pod!.material).not.toBe(boss);
		expect((pod!.material as ShaderMaterial).getActiveTextures()).not.toContain(paint);
	});

	it('Cel keeps the skinning working: the bones still drive the vertices', async () => {
		const rigged = ids.filter((id) => FOE_LOOKS[id].rig);
		expect(rigged.length).toBeGreaterThan(0);
		for (const id of rigged) {
			const look = FOE_LOOKS[id];
			if (look.source.kind !== 'kit' || !look.rig) continue;
			const node = new TransformNode(id, scene);
			const meshes = await loadPodModel(scene, look.source.item, node, 'cel');
			shadeFoes(scene, meshes, 'cel');
			rigPod(scene, node, meshes, look.rig);
			const drawn = meshes.filter((m) => m.getTotalVertices() > 0);
			expect(drawn.length).toBeGreaterThan(0);
			for (const mesh of drawn) {
				expect(isFoeCel(mesh.material)).toBe(true);
				const skeleton = mesh.skeleton!;
				expect(skeleton).toBeTruthy();
				expect(mesh.useBones).toBe(true);
				expect(mesh.computeBonesUsingShaders).toBe(true);
				const n = mesh.getTotalVertices();
				expect(mesh.getVerticesData('matricesIndices')?.length).toBe(n * 4);
				expect(mesh.getVerticesData('matricesWeights')?.length).toBe(n * 4);
				skeleton.prepare(true);
				const rest = Array.from(mesh.getPositionData(true)!);
				// Lift the root bone: every vertex hangs from it, so every one moves.
				skeleton.bones[0]!.setPosition(new Vector3(0, 2, 0));
				skeleton.prepare(true);
				const moved = Array.from(mesh.getPositionData(true)!);
				expect(moved.length).toBe(rest.length);
				for (let v = 0; v < n; v++) {
					expect(moved[v * 3 + 1]! - rest[v * 3 + 1]!).toBeCloseTo(2, 4);
				}
			}
		}
	});
});
