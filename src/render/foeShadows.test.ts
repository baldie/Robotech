// Every enemy casts a shadow (#1131): whatever its kind, loaded or copied for
// a wave's escort, its meshes reach the sun's cascades (lighting.shade) and
// the city's own shadow pass (casters.ts, city/foeCasters.ts), and leave
// both when they are disposed.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOE_LOOKS, PODS, type FoeModelId } from '../core/foes/pods';
import { foeCasters } from './casters';
import { gatherFoeCasters } from './city/foeCasters';
import { FOE_BUDGET } from './city/shadowMath';
import { createMissionView } from './mission';

// The power armour's model: a root with one textured part, as the glTF loader gives it.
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

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

/**
 * A scene with a sun's shadow generator, and the foes' view wired to it as
 * scene.ts wires it to lighting.shade (NullEngine cannot build the cascaded
 * one: this is its base class, shaded the same way).
 */
function setup() {
	const scene = new Scene(engine);
	scene.activeCamera = new FreeCamera('eye', new Vector3(0, 20, -100), scene);
	const sun = new DirectionalLight('sun', new Vector3(0, -1, 0.3), scene);
	const generator = new ShadowGenerator(256, sun);
	const view = createMissionView(scene, {
		onMeshes: (meshes) => {
			for (const mesh of meshes) {
				generator.addShadowCaster(mesh, false);
				mesh.receiveShadows = true;
			}
		},
		pods: PODS,
		podWalk: true
	});
	const renderList = () => generator.getShadowMap()!.renderList!;
	/** Shows the intruder and one escort in `kind`, and waits for its model. */
	async function show(kind: FoeModelId) {
		view.lead(at(0), at(0), still, 1, false, { model: kind } as never);
		await settle();
		// The fixed ticks above can be too few on a loaded CI runner (#1442): wait
		// for the intruder's model itself, not a tick count.
		await vi.waitFor(
			() => {
				scene.render();
				const pivot = scene.getTransformNodeByName('Intruder pivot');
				expect(pivot && parts(pivot).some((m) => m.isEnabled())).toBe(true);
			},
			{ timeout: 10_000, interval: 5 }
		);
		view.escorts(
			[
				{
					before: at(30),
					now: at(30),
					orientation: still,
					moving: false,
					look: { model: kind }
				} as never
			],
			1
		);
		// The escort's model loads on its own too: wait for it, as for the intruder.
		await vi.waitFor(
			() => {
				scene.render();
				const pivot = scene.getTransformNodeByName('Escort pivot 0');
				expect(pivot && parts(pivot).length > 0).toBe(true);
			},
			{ timeout: 10_000, interval: 5 }
		);
	}
	/** The city pass's casters this frame. */
	const cityCasters = () => gatherFoeCasters(scene, { x: 0, y: 0, z: 0 }, FOE_BUDGET, []);
	return { scene, view, renderList, show, cityCasters };
}

/** Lets the mocked loads and the shader compiles they wait on resolve. */
async function settle() {
	for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
}

const parts = (node: TransformNode) =>
	node.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);

describe('every enemy casts a shadow (#1131)', () => {
	it.each(KINDS)(
		'%s: the intruder and its escort cast in the sun and in the city',
		async (kind) => {
			const { scene, renderList, show, cityCasters } = setup();
			await show(kind);
			const intruder = parts(scene.getTransformNodeByName('Intruder pivot')!).filter((m) =>
				m.isEnabled()
			);
			const escort = parts(scene.getTransformNodeByName('Escort pivot 0')!);
			expect(intruder.length).toBeGreaterThan(0);
			expect(escort.length).toBeGreaterThan(0);
			for (const mesh of [...intruder, ...escort]) {
				expect(renderList(), mesh.name).toContain(mesh);
				expect(mesh.receiveShadows, mesh.name).toBe(true);
			}
			const casting = cityCasters();
			for (const mesh of [...intruder, ...escort]) expect(casting, mesh.name).toContain(mesh);
		}
	);

	it.each(KINDS)('%s: leaves both when disposed', async (kind) => {
		const { scene, renderList, show, cityCasters } = setup();
		await show(kind);
		const escort = scene.getTransformNodeByName('Escort pivot 0')!;
		const gone: AbstractMesh[] = parts(escort);
		escort.dispose();
		for (const mesh of gone) {
			expect(renderList(), mesh.name).not.toContain(mesh);
			expect(cityCasters(), mesh.name).not.toContain(mesh);
		}
		for (const foe of foeCasters(scene))
			for (const mesh of gone) expect(foe.meshes.has(mesh)).toBe(false);
	});

	it('casts nothing of a foe that is not shown', async () => {
		const { scene, view, show, cityCasters } = setup();
		await show('regult');
		view.escorts([], 1);
		const escort = parts(scene.getTransformNodeByName('Escort pivot 0')!);
		for (const mesh of escort) expect(cityCasters()).not.toContain(mesh);
	});

	it('keeps to the budget, nearest first, whole foes only', async () => {
		const { scene, show } = setup();
		await show('regult');
		const intruder = parts(scene.getTransformNodeByName('Intruder pivot')!).filter((m) =>
			m.isEnabled()
		);
		const escort = parts(scene.getTransformNodeByName('Escort pivot 0')!);
		const one = intruder.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
		// Room for one: the escort, 30 m off, is nearer a focus at x = 40.
		const casting = gatherFoeCasters(scene, { x: 40, y: 20, z: 0 }, one, []);
		expect(casting).toEqual(escort);
	});
});
