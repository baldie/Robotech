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
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOE_LOOKS, PODS, type FoeModelId } from '../core/foes/pods';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { foeCasters, setPlayerFocus } from './casters';
import { gatherFoeCasters, inSquareOf } from './city/foeCasters';
import { CITY_LOOK } from './city/looks';
import { castFocus } from './city/shadowFocus';
import {
	cascadeCenter,
	cascadesFor,
	FOE_BUDGET,
	FOE_BUDGET_LOW_POWER,
	lightMatrix
} from './city/shadowMath';
import type { FoeShade } from './foeShade';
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
	// The cel shading's white 1x1 map never reports ready on NullEngine (no
	// upload), so its material's compile, which an escort's copy waits on,
	// never ends here: in a browser it does in a frame or two.
	vi.spyOn(ShaderMaterial.prototype, 'forceCompilationAsync').mockResolvedValue(undefined);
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
function setup(foeShade: FoeShade = 'smooth') {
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
		podWalk: true,
		foeShade
	});
	const renderList = () => generator.getShadowMap()!.renderList!;
	const escort = {
		before: at(30),
		now: at(30),
		orientation: still,
		moving: false
	};
	/**
	 * Shows the intruder and one escort in `kind`, frame after frame as main.ts
	 * does, until the escort wears its model.
	 *
	 * An escort is a copy of the intruder's model, made by the first
	 * `escorts()` call after that model has loaded *and its shaders have
	 * compiled* (mission.ts, `escortPivot`). The game asks every frame, so the
	 * copy appears a frame after the compile. This test used to ask once, as
	 * soon as the intruder's meshes were parented, which comes before the
	 * compile. In the file's first case (queadluun), the compile also pays for
	 * the cold `import()` of Babylon's StandardMaterial shaders and a 16 ms
	 * readiness poll (19–34 ms, against 3–5 ms in later cases). On a loaded
	 * runner, that single call could come too early, so the escort was never
	 * copied (#1535).
	 */
	async function show(kind: FoeModelId) {
		const look = { model: kind } as never;
		await vi.waitFor(
			() => {
				view.lead(at(0), at(0), still, 1, false, look);
				view.escorts([{ ...escort, look } as never], 1);
				scene.render();
				const pivot = scene.getTransformNodeByName('Escort pivot 0');
				expect(pivot && parts(pivot).length > 0, 'the escort wears its model').toBe(true);
			},
			{ timeout: 10_000, interval: 5 }
		);
	}
	/**
	 * The city pass's casters this frame (city/shadowRig.ts): what each of a
	 * device's cascades gathers, squared on the rig's focus, desktop's two and
	 * a phone's one. Each cascade's own list: a caster missing from one is
	 * missing from the street there.
	 */
	const cityCasters = (lowPower = false): AbstractMesh[][] => {
		const eye = scene.activeCamera!.globalPosition;
		const focus = castFocus(scene, eye, new Vector3());
		return cascadesFor(lowPower, true).map((cascade) => {
			const center: [number, number, number] = [0, 0, 0];
			cascadeCenter(center, focus, { x: 0, z: 1 }, cascade);
			const matrix = lightMatrix(new Float32Array(16), CITY_LOOK.key, center, cascade);
			const budget = lowPower ? FOE_BUDGET_LOW_POWER : FOE_BUDGET;
			return gatherFoeCasters(scene, focus, budget, [], inSquareOf(matrix));
		});
	};
	return { scene, view, renderList, show, cityCasters };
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
			const casting = cityCasters().flat();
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
			expect(cityCasters().flat(), mesh.name).not.toContain(mesh);
		}
		for (const foe of foeCasters(scene))
			for (const mesh of gone) expect(foe.meshes.has(mesh)).toBe(false);
	});

	// #1535: a slow first compile (cold shader import, loaded runner) must not
	// leave the escort undressed. Its copy comes on a later frame.
	it('dresses and casts an escort however long the intruder takes to compile', async () => {
		const compile = StandardMaterial.prototype.forceCompilationAsync;
		vi.spyOn(StandardMaterial.prototype, 'forceCompilationAsync').mockImplementation(
			async function (this: StandardMaterial, ...args) {
				await new Promise((r) => setTimeout(r, 60));
				return compile.apply(this, args);
			}
		);
		const { scene, renderList, show } = setup();
		await show('queadluun');
		const escort = parts(scene.getTransformNodeByName('Escort pivot 0')!);
		expect(escort.length).toBeGreaterThan(0);
		for (const mesh of escort) expect(renderList(), mesh.name).toContain(mesh);
	});

	it('casts nothing of a foe that is not shown', async () => {
		const { scene, view, show, cityCasters } = setup();
		await show('regult');
		view.escorts([], 1);
		const escort = parts(scene.getTransformNodeByName('Escort pivot 0')!);
		for (const mesh of escort) expect(cityCasters().flat()).not.toContain(mesh);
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

const SHADES: readonly FoeShade[] = ['smooth', 'flat', 'cel'];

// #1512: in the city on foot, intruders in the street beside the pilot cast
// nothing. The shadow maps centred on the parked machine, wherever the pilot
// had walked: a street or two off, every caster near them, the foes among
// them, was outside every square. Every kind, in every shading the menu
// offers, casts beside a pilot far from their machine.
describe('every intruder casts beside the pilot, every kind and shading (#1512)', () => {
	const cases = KINDS.flatMap((kind) => SHADES.map((shade) => [kind, shade] as const));
	it.each(cases)('%s in %s', async (kind, shade) => {
		const { scene, renderList, show, cityCasters } = setup(shade);
		// The machine parked 600 m off; the pilot on foot among the foes.
		const parked = new TransformNode('Flight pivot', scene);
		parked.position.set(-600, 8, 0);
		setPlayerFocus(scene, { x: 10, y: 0, z: 0 });
		await show(kind);
		const meshes = [
			...parts(scene.getTransformNodeByName('Intruder pivot')!).filter((m) => m.isEnabled()),
			...parts(scene.getTransformNodeByName('Escort pivot 0')!)
		];
		expect(meshes.length).toBeGreaterThan(1);
		for (const mesh of meshes) {
			// The sun's cascades (the battle and the chase), in whatever material the shading gave it.
			expect(renderList(), mesh.name).toContain(mesh);
			const material = mesh.material;
			expect(material?.needAlphaBlendingForMesh(mesh) ?? false, mesh.name).toBe(false);
			// The city's own pass: every cascade of a desktop and a phone takes it.
			for (const lowPower of [false, true])
				for (const [i, casting] of cityCasters(lowPower).entries())
					expect(casting, `${mesh.name}, cascade ${i}${lowPower ? ' (phone)' : ''}`).toContain(
						mesh
					);
		}
		// Back in the machine, the maps follow it again.
		setPlayerFocus(scene, null);
		expect(castFocus(scene, new Vector3(), new Vector3()).x).toBe(-600);
	});
});
