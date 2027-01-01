import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { craftAccentOf } from './craftAccent';
import { createTransformView, GUARDIAN_CLIP } from './transform';
import { createScene, intruderLoads } from './scene';
import { createMission } from '../core/mission/sequencer';
import { BACKDROP_GROUP, WORLD_GROUP } from './groups';
import { CRAFTS, INTRUDER_CRAFT, PLAYER_CRAFT, type CraftId } from '../core/craft';
import { LOADED_MODELS, modelRoot } from './gameAssets';
import { BACKDROP_SETTLED, BREACH_SETTLED, type SettledTarget } from './settle';

// NullEngine has neither a GPU cube texture nor a browser asset transport.
vi.mock('./cube', () => ({ bakeCube: () => ({ isReady: () => true }) }));
/** Set by a test to stand in for the glTF loader's file requests. */
const loader = vi.hoisted(() => ({
	files: undefined as
		((scene: Scene, url: string, onParsed?: (data: object) => void) => Promise<void>) | undefined,
	/** Set by a test to fill the containers it loads (the hero's variants, #332). */
	fill: undefined as ((container: AssetContainer, scene: Scene) => void) | undefined
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	ImportMeshAsync: async (
		url: string,
		scene: Scene,
		options?: { pluginOptions?: { gltf?: { onParsed?: (data: object) => void } } }
	) => {
		await loader.files?.(scene, url, options?.pluginOptions?.gltf?.onParsed);
		return { meshes: [new Mesh(url, scene)], transformNodes: [] };
	},
	// The battle's flagship (#155): an empty container unless a test holds it back.
	LoadAssetContainerAsync: async (url: string, scene: Scene) => {
		await loader.files?.(scene, url);
		const { AssetContainer } = await import('@babylonjs/core/assetContainer');
		const container = new AssetContainer(scene);
		// The battle pods' kit (#448, standard since #619): a loader root to copy,
		// as the real glb has, so the intruder's pod can be made from it.
		if (url.includes('/kits/sd_macross/')) {
			const root = new Mesh('__root__', scene);
			scene.removeMesh(root);
			container.meshes.push(root);
		}
		loader.fill?.(container, scene);
		return container;
	}
}));
/** The sealed SDF-1 (#282, the standard since #589): a stand-in mesh, and the ids asked for. */
const sealed = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock('./sealedModel', async (original) => ({
	...(await original<object>()),
	loadSealedModel: async (scene: Scene, id: string) => {
		sealed.asked.push(id);
		const { AssetContainer } = await import('@babylonjs/core/assetContainer');
		const container = new AssetContainer(scene);
		const mesh = new Mesh(`sealed ${id}`, scene);
		scene.removeMesh(mesh);
		container.meshes.push(mesh);
		return container;
	}
}));
/** Set by a test to make the Earth's maps never arrive. */
const earthLoad = vi.hoisted(() => ({ hang: false }));
vi.mock('./earth', async (original) => {
	const real = await original<typeof import('./earth')>();
	return {
		...real,
		createEarth: (...args: Parameters<typeof real.createEarth>) => {
			const earth = real.createEarth(...args);
			return earth && earthLoad.hang ? { ...earth, ready: new Promise<void>(() => {}) } : earth;
		}
	};
});
let engine: NullEngine;

beforeEach(() => {
	engine = new NullEngine();
});

afterEach(() => {
	loader.files = undefined;
	loader.fill = undefined;
	earthLoad.hang = false;
	sealed.asked.length = 0;
	delete (globalThis as SettledTarget)[BACKDROP_SETTLED];
	delete (globalThis as SettledTarget)[BREACH_SETTLED];
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	engine.dispose();
});

describe('createScene', () => {
	it('builds, steps and renders the flight scene while doing it', async () => {
		const game = await createScene(engine);

		expect(game.scene.meshes.map((mesh) => mesh.name)).toEqual(
			expect.arrayContaining([
				'/assets/new-veritech/battloid/scene.gltf',
				'sealed sdf1b',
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
		game.render(
			pose,
			{
				eye: { x: 0, y: 8, z: -32 },
				target: pose.position,
				up: { x: 0, y: 1, z: 0 },
				boomOrientation: pose.orientation
			},
			0.375
		);

		game.scene.dispose();
	});

	it('reports the load finished even when the server never sends a size', async () => {
		// The mocked loader sends no progress events at all, like a response
		// without Content-Length: the bar must still reach the end (#69).
		const seen: number[] = [];
		const game = await createScene(engine, (fraction) => seen.push(fraction));
		expect(seen.length).toBeGreaterThan(0);
		expect(seen[seen.length - 1]).toBe(1);
		game.scene.dispose();
	});

	it('starts the game without the Earth: a hung map never holds the loading screen (#161 review)', async () => {
		earthLoad.hang = true;
		const seen: number[] = [];
		const hung = Symbol('hung');
		const result = await Promise.race([
			createScene(engine, (fraction) => seen.push(fraction)),
			new Promise<typeof hung>((resolve) => setTimeout(() => resolve(hung), 3000))
		]);
		expect(result).not.toBe(hung);
		// The bar ends with the models, and the scene is handed over with it:
		// nothing is left to sit at 100% waiting for a decorative image.
		expect(seen[seen.length - 1]).toBe(1);
		// The visual capture's flag stays down, so it is the capture that waits.
		expect((globalThis as SettledTarget)[BACKDROP_SETTLED]).toBeFalsy();
		if (result !== hung) result.scene.dispose();
	});

	it('raises the backdrop flag once the Earth has settled, so the visual capture can wait on it', async () => {
		const game = await createScene(engine);
		// NullEngine has no image transport: the maps fail at once, and failed is settled.
		for (let i = 0; i < 50 && !(globalThis as SettledTarget)[BACKDROP_SETTLED]; i++) {
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		expect((globalThis as SettledTarget)[BACKDROP_SETTLED]).toBe(true);
		game.scene.dispose();
	});

	it('raises the breach flag once its painted textures are in, a few frames after boot (#201 review)', async () => {
		const game = await createScene(engine);
		const flag = () => (globalThis as SettledTarget)[BREACH_SETTLED];
		expect(flag()).toBeFalsy();
		// One texture job a frame; NullEngine has no canvas, so each settles at once.
		for (let i = 0; i < 5; i++) game.scene.render();
		for (let i = 0; i < 50 && !flag(); i++) await new Promise((r) => setTimeout(r, 10));
		expect(flag()).toBe(true);
		game.scene.dispose();
	});

	it('does not read full when only the glTF JSON has arrived (#71)', async () => {
		// The glTF loader opens its JSON, then its bin, through the scene, and
		// sums them itself: once the JSON is in, that sum says loaded === total.
		// The bar must count each request against the model's real weight.
		vi.spyOn(Scene.prototype, '_loadFile').mockImplementation((url, _onSuccess, onProgress) => {
			const json = String(url).endsWith('.gltf');
			const [loaded, total] = json ? [94_628, 94_628] : [500_000, 1_130_845];
			onProgress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
			return {} as ReturnType<Scene['_loadFile']>;
		});
		const seen: number[] = [];
		let afterJson = 0;
		loader.files = async (scene, url) => {
			scene._loadFile(url, () => {});
			// Both models' JSON is in before either bin reports.
			await Promise.resolve();
			afterJson ||= seen[seen.length - 1] ?? 0;
			scene._loadFile(url.replace('scene.gltf', 'scene.bin'), () => {});
		};
		const game = await createScene(engine, (fraction) => seen.push(fraction));
		expect(afterJson).toBeGreaterThan(0);
		expect(afterJson).toBeLessThan(0.1);
		// The bins moved it on, and only the loaded scene filled it.
		expect(seen[seen.length - 2]).toBeGreaterThan(afterJson);
		expect(seen[seen.length - 2]).toBeLessThan(1);
		expect(seen[seen.length - 1]).toBe(1);
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]!);
		game.scene.dispose();
	});

	it('draws the backdrop in its own group under the world, so it never covers the ship (#68 review)', async () => {
		const game = await createScene(engine);
		// The intruder loads after the first frame: the world group must catch it too.
		const idle = createMission();
		game.mission.update(idle, idle, 0);
		await game.mission.loaded;
		const backdrop = /^(stars|backdrop|battle |earth$)/;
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
		game.scene.dispose();
	});

	it('picks its looks from the search it is given, not the page', async () => {
		const battle = (game: { scene: Scene }) =>
			game.scene.meshes.filter((m) => m.name.startsWith('battle ')).length;
		const shown = await createScene(engine, undefined, { search: '' });
		expect(battle(shown)).toBeGreaterThan(0);
		const off = await createScene(engine, undefined, { search: '?battle=off&light=off' });
		expect(battle(off)).toBe(0);
		expect(off.scene.getLightByName('key')).not.toBeNull();
		expect(off.scene.getLightByName('sun')).toBeNull();
		shown.scene.dispose();
		off.scene.dispose();
	});

	it('keeps the heat shimmer off a coarse pointer that can hover: the budget errs cheap', async () => {
		const shimmer = (game: { scene: Scene }) =>
			game.scene.activeCamera!._postProcesses.filter((p) => p?.name === 'heat shimmer').length;
		const desktop = await createScene(engine);
		expect(shimmer(desktop)).toBe(1);
		desktop.scene.dispose();
		// A touch screen that also reports hover: an S-Pen phone, a TV browser.
		vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
		const pen = await createScene(engine);
		expect(shimmer(pen)).toBe(0);
		pen.scene.dispose();
	});

	it('leaves only the shimmer on the camera on low power and with ?bloom=off (#206)', async () => {
		const names = (game: { scene: Scene }) =>
			game.scene.activeCamera!._postProcesses.filter((p) => !!p).map((p) => p!.name);
		const desktop = await createScene(engine, undefined, { search: '' });
		expect(names(desktop)[0]).toBe('heat shimmer');
		expect(names(desktop).length).toBeGreaterThan(1);
		desktop.scene.dispose();
		for (const options of [
			{ search: '?shimmer=1', lowPower: true },
			{ search: '?bloom=off', lowPower: false }
		]) {
			const game = await createScene(engine, undefined, options);
			expect(names(game)).toEqual(['heat shimmer']);
			game.scene.dispose();
		}
	});

	it('loads the intruder after the first frame, not before it', async () => {
		// The intruder is a battle pod (#448, standard since #619): a copy out of the SD kit.
		const game = await createScene(engine);
		const names = () => game.scene.meshes.map((mesh) => mesh.name);
		expect(names()).not.toContain('regult __root__');
		const idle = createMission();
		game.mission.update(idle, idle, 0);
		await game.mission.loaded;
		expect(names()).toContain('regult __root__');
		game.scene.dispose();
		// `?pods=off`: the power armour, as before.
		const armour = await createScene(engine, undefined, { search: '?pods=off' });
		const its = () => armour.scene.meshes.map((mesh) => mesh.name);
		expect(its()).not.toContain('/assets/meltrandi/slice/scene.gltf');
		armour.mission.update(idle, idle, 0);
		await armour.mission.loaded;
		expect(its()).toContain('/assets/meltrandi/slice/scene.gltf');
		armour.scene.dispose();
	});
});

describe('the city biome (#244)', () => {
	it('never downloads the SDF-1 or the intruder: the city is inside the one and never meets the other', async () => {
		const requested: string[] = [];
		loader.files = async (_scene, url) => void requested.push(url);
		const seen: number[] = [];
		const game = await createScene(engine, (fraction) => seen.push(fraction), { biome: 'city' });
		const idle = createMission();
		for (let i = 0; i < 3; i++) game.mission.update(idle, idle, 0);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(requested).toContain('/assets/new-veritech/battloid/scene.gltf');
		expect(requested.some((url) => url.includes('/sdf1/'))).toBe(false);
		expect(requested.some((url) => url.includes('/meltrandi/'))).toBe(false);
		// The load bar still ends, over the one model it waited for.
		expect(seen[seen.length - 1]).toBe(1);
		game.scene.dispose();
	});

	it('still loads both in space: the SDF-1 sealed, never the old one (#589, #717)', async () => {
		const requested: string[] = [];
		loader.files = async (_scene, url) => void requested.push(url);
		const game = await createScene(engine);
		const idle = createMission();
		game.mission.update(idle, idle, 0);
		await game.mission.loaded;
		expect(sealed.asked).toEqual(['sdf1b']);
		expect(requested.some((url) => url.includes('/sdf1/'))).toBe(false);
		// The intruder is a battle pod (#448, standard since #619), out of the SD kit.
		expect(requested).toContain('/assets/kits/sd_macross/scene.glb');
		game.scene.dispose();
	});
});

describe('the battle hulls (#155 review)', () => {
	it('asks for the battle hulls after the craft has asked for its own files, not after they are in (#3101)', async () => {
		const asked: string[] = [];
		let parsed: () => void = () => {};
		let craftIn: () => void = () => {};
		loader.files = (_scene, url, onParsed) => {
			asked.push(url);
			if (!url.includes('new-veritech')) return Promise.resolve();
			parsed = () => onParsed?.({});
			return new Promise((resolve) => (craftIn = resolve));
		};
		const hulls = () => asked.filter((url) => /flagship|nupetiet/.test(url));
		const building = createScene(engine);
		const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
		await settle();
		expect(asked.some((url) => url.includes('new-veritech'))).toBe(true);
		expect(hulls()).toEqual([]);
		parsed();
		await settle();
		expect(hulls()).toHaveLength(2);
		craftIn();
		(await building).scene.dispose();
	});

	it('does not hold the first frame for the 3D hulls: the silhouettes stand in', async () => {
		// A stalled flagship request must not freeze boot. Earlier tests' scenes
		// may still raise the capture's flag as they settle: let them, then clear it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		delete (globalThis as SettledTarget)[BACKDROP_SETTLED];
		loader.files = (_scene, url) =>
			url.includes('/flagship/') ? new Promise(() => {}) : Promise.resolve();
		const game = await createScene(engine);
		expect(game.scene.meshes.some((mesh) => mesh.name === 'battle ships')).toBe(true);
		expect(game.scene.meshes.some((mesh) => mesh.name.startsWith('battle hull'))).toBe(false);
		// The capture's flag waits for the hulls too.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect((globalThis as SettledTarget)[BACKDROP_SETTLED]).toBeFalsy();
		game.scene.dispose();
	});
});

describe('the backdrop at infinity (#1086, #1234)', () => {
	/** Every view the game hands the camera, as an eye offset from the craft, a look and an up. */
	const MODES = {
		chase: { eye: [0, 8, -32], look: [0, -8, 32], up: [0, 1, 0], zoom: 1 },
		cockpit: { eye: [0, 1.2, 2], look: [0.1, 0, 1], up: [0, 1, 0], zoom: 1 },
		'on foot': { eye: [0, 1.7, -4], look: [0.4, 0.05, 1], up: [0, 1, 0], zoom: 1 },
		'the hold cutscene': { eye: [-6, 3, 0], look: [1, 0.3, 0.2], up: [0, 1, 0], zoom: 2.5 },
		'a rolled turn': { eye: [0, 8, -32], look: [0.6, -0.2, 1], up: [0.3, 1, 0], zoom: 1 }
	} as const;
	const at = (v: readonly number[], o: { x: number; y: number; z: number }) => ({
		x: o.x + v[0]!,
		y: o.y + v[1]!,
		z: o.z + v[2]!
	});

	/** Where each backdrop mesh's sample vertices land on screen, after it renders. */
	function onScreen(game: Awaited<ReturnType<typeof createScene>>) {
		const camera = game.scene.activeCamera!;
		const viewProjection = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
		const g = camera.globalPosition;
		const out: number[] = [];
		for (const mesh of game.scene.meshes) {
			if (mesh.renderingGroupId !== BACKDROP_GROUP || !mesh.isEnabled()) continue;
			expect(mesh.infiniteDistance, mesh.name).toBe(true);
			// No lag: this frame's world matrix sits on this frame's eye.
			const w = mesh.getWorldMatrix().m;
			const tolerance = 1e-6 * Math.hypot(g.x, g.y, g.z) + 1e-3;
			expect(Math.abs(w[12]! - mesh.position.x - g.x), mesh.name).toBeLessThan(tolerance);
			expect(Math.abs(w[13]! - mesh.position.y - g.y), mesh.name).toBeLessThan(tolerance);
			expect(Math.abs(w[14]! - mesh.position.z - g.z), mesh.name).toBeLessThan(tolerance);
			const data = mesh.getVerticesData(VertexBuffer.PositionKind);
			if (!data) continue;
			const n = data.length / 3;
			const m = mesh.getWorldMatrix().multiply(viewProjection);
			for (const i of [0, Math.floor(n / 2), n - 1]) {
				const c = Vector4.TransformCoordinates(
					new Vector3(data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!),
					m
				);
				// The clip position's direction: the screen position, and well
				// conditioned for a vertex beside or behind the eye.
				const length = Math.hypot(c.x, c.y, c.w);
				out.push(c.x / length, c.y / length, c.w / length);
			}
		}
		return out;
	}

	it('keeps every layer where it was on screen as the camera moves without turning, in every mode', async () => {
		let url = '';
		loader.files = async (_scene, u) => {
			url = u;
		};
		// The 3D hulls in too: a flagship with its light level of detail.
		loader.fill = (container, scene) => {
			if (!url.includes('/flagship/')) return;
			const hull = CreateBox('flagship lod1', { width: 4024, height: 700, depth: 570 }, scene);
			hull.material = new PBRMaterial('flagship hull', scene);
			scene.removeMesh(hull);
			container.meshes.push(hull);
		};
		const game = await createScene(engine);
		await vi.waitFor(() =>
			expect(game.scene.meshes.some((m) => m.name.startsWith('battle hull'))).toBe(true)
		);
		// The mocked cube (above) is no texture a PBR draw can read.
		game.scene.environmentTexture = null;
		const pose = {
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 120
		};
		for (const tilt of [0, 0.35]) {
			// The city tips the battle over its skyline (#1013); space keeps it level.
			game.tiltBattle(tilt);
			for (const [name, mode] of Object.entries(MODES)) {
				const view = (craft: { x: number; y: number; z: number }) => {
					const eye = at(mode.eye, craft);
					return {
						eye,
						target: at(mode.look, eye),
						up: { x: mode.up[0], y: mode.up[1], z: mode.up[2] },
						boomOrientation: pose.orientation,
						zoom: mode.zoom
					};
				};
				const fly = (craft: { x: number; y: number; z: number }) => {
					game.render({ ...pose, position: craft }, view(craft), 0.375);
					return onScreen(game);
				};
				const still = fly({ x: 0, y: 0, z: 0 });
				expect(still.length, name).toBeGreaterThan(0);
				const close = (now: number[], label: string) => {
					expect(now.length, label).toBe(still.length);
					for (const [i, v] of now.entries()) expect(v, label).toBeCloseTo(still[i]!, 5);
				};
				// Within one frame: a long jump between two renders.
				close(fly({ x: 1830, y: -412, z: 6517 }), `${name}, one frame`);
				// Across many frames: a run of small steps, as flight makes them.
				for (let k = 1; k <= 30; k++) {
					close(fly({ x: 4 * k, y: 0.5 * k, z: 12 * k }), `${name}, frame ${k}`);
				}
				// Straight up and down (#1234): a climb in one frame, then a dive frame by frame.
				close(fly({ x: 0, y: 2400, z: 0 }), `${name}, a climb`);
				for (let k = 1; k <= 30; k++) {
					close(fly({ x: 0, y: 300 - 12 * k, z: 0 }), `${name}, a dive, frame ${k}`);
				}
				// The camera's bob and shake (#1234): centimetres up and down, frame by frame.
				for (let k = 1; k <= 30; k++) {
					const bob = 0.15 * Math.abs(Math.sin(k * 0.4)) + 0.04 * Math.sin(k * 3.1);
					close(fly({ x: 0.05 * Math.sin(k * 2.3), y: bob, z: 0.3 * k }), `${name}, bob ${k}`);
				}
			}
		}
		game.scene.dispose();
	});
});

describe('the player’s craft (#4342)', () => {
	it.each([
		['', 'new-veritech', 'vermillion'],
		['?newveritech=off', 'vermillion', 'new-veritech']
	])('with the link "%s" is %s, and never downloads %s as well', async (search, flown, other) => {
		for (const biome of ['space', 'city'] as const) {
			const requested: string[] = [];
			loader.files = async (_scene, url) => void requested.push(url);
			const game = await createScene(engine, undefined, { search, biome });
			// The run's arrival in the city fetches it again, whole: the same craft.
			await game.loadCraft('battloid', createTransformView);
			expect(requested.filter((url) => url.includes(`/${flown}/`))).toHaveLength(2);
			expect(requested.filter((url) => url.includes(`/${other}/`))).toEqual([]);
			game.scene.dispose();
		}
	});
});

describe('the craft table (#152)', () => {
	it('lists every craft model among the models a browser can load', () => {
		for (const craft of Object.values(CRAFTS)) expect(LOADED_MODELS).toContain(craft.model);
	});

	it('hangs each craft model off a node turned by its alignment, and its plumes off the pivot', async () => {
		// The intruder flies as its craft only with the battle pods off (#619).
		const game = await createScene(engine, undefined, {
			search: '?pods=off&newveritech=off'
		});
		game.mission.update(createMission(), createMission(), 0);
		await game.mission.loaded;
		const check = (id: CraftId) => {
			const craft = CRAFTS[id];
			const model = game.scene.getMeshByName(`${modelRoot(craft.model)}scene.gltf`)!;
			const plumes = game.scene.getMeshByName(`${id} afterburners`)!;
			expect(model, id).toBeTruthy();
			expect(plumes.parent, id).toBe(model.parent!.parent);
			const q = (model.parent as TransformNode).rotationQuaternion!;
			expect([q.x, q.y, q.z, q.w], id).toEqual([
				craft.alignment.x,
				craft.alignment.y,
				craft.alignment.z,
				craft.alignment.w
			]);
			expect(plumes.getTotalVertices(), id).toBeGreaterThan(0);
		};
		check(PLAYER_CRAFT);
		check(INTRUDER_CRAFT);
		game.scene.dispose();
	});
});

describe('the SDF-1 scale (#96)', () => {
	it('scales the loaded ship by SDF1_SCALE exactly once, multiplied into the root', () => {
		const source = readFileSync(join(import.meta.dirname, 'scene.ts'), 'utf8');
		expect(source.split('ship.scaling.scaleInPlace(SDF1_SCALE)')).toHaveLength(2);
		expect(source.split('scaleInPlace(SDF1_SCALE)')).toHaveLength(2);
		// Setting the scaling would lose the loader's handedness flip.
		expect(source).not.toMatch(/ship\.scaling\.(set|copyFrom)/);
	});
});

describe('the hero swapped in on the arrival (#302, #332)', () => {
	const pose = {
		position: { x: 0, y: 0, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 120
	};
	const chase = {
		eye: { x: 0, y: 8, z: -32 },
		target: pose.position,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: pose.orientation
	};
	const atRest = { right: 0, left: 0, bob: 0 };

	it('shows the form the run is in, not wherever its clip got to while it loaded', async () => {
		const game = await createScene(engine);
		let wing: TransformNode | null = null;
		loader.fill = (container, scene) => {
			const root = new Mesh('__root__', scene);
			wing = new TransformNode('Transform:Bone.Wing.R.Broid_117', scene);
			wing.parent = root;
			wing.rotationQuaternion = Quaternion.Identity();
			const turn = new Animation(
				'wing',
				'rotationQuaternion',
				30,
				Animation.ANIMATIONTYPE_QUATERNION
			);
			turn.setKeys([
				{ frame: 0, value: Quaternion.Identity() },
				{ frame: 60, value: Quaternion.RotationYawPitchRoll(Math.PI / 2, 0, 0) }
			]);
			const clip = new AnimationGroup(GUARDIAN_CLIP, scene);
			clip.addTargetedAnimation(turn, wing);
			container.meshes.push(root);
			container.transformNodes.push(wing);
			container.animationGroups.push(clip);
			// The glTF loader starts a model's first clip as it loads: by the
			// swap, under the arrival's black, it has played on to Guardian.
			clip.start(true);
			clip.goToFrame(60);
		};
		const swap = await game.loadCraft('guardian', createTransformView);
		swap();
		// The run is a fighter: the arrival never pressed the transform.
		game.render(pose, chase, 0, null, { progress: 0, gait: atRest });
		const q = wing!.rotationQuaternion!;
		expect(Math.abs(q.w)).toBeCloseTo(1, 6);
		game.scene.dispose();
	});

	it('has the muzzle where the gun will be drawn, not a frame behind a moving craft (#4386)', async () => {
		const game = await createScene(engine);
		loader.fill = (container, scene) => {
			const root = new Mesh('__root__', scene);
			const gun = new TransformNode('Transform:GUN_Bone_8', scene);
			gun.parent = root;
			container.meshes.push(root);
			container.transformNodes.push(gun);
		};
		(await game.loadCraft('battloid', createTransformView))();
		game.render(pose, chase, 0);
		const drawn = { ...game.muzzle()! };
		const { x, y, z } = pose.position;
		expect(game.muzzle(pose.position)).toEqual(drawn);
		const moved = game.muzzle({ x: x + 3, y, z: z + 20 })!;
		expect(moved.x - drawn.x).toBeCloseTo(3, 4);
		expect(moved.z - drawn.z).toBeCloseTo(20, 4);
		// A gun drawn bigger has its muzzle that much further on (#4479).
		const gun = game.scene.transformNodes.find((n) => /GUN_Bone/.test(n.name))!;
		const reach = () => {
			const at = gun.getAbsolutePosition();
			const m = game.muzzle()!;
			return Math.hypot(m.x - at.x, m.y - at.y, m.z - at.z);
		};
		const was = reach();
		gun.scaling.setAll(1.2);
		expect(reach()).toBeCloseTo(was * 1.2, 4);
		expect(game.gunSize()).toBeCloseTo(1.2);
		game.scene.dispose();
	});

	it('applies setCraftColour to yellow accents, persists across loadCraft, and keeps single player untouched (#3649)', async () => {
		const game = await createScene(engine);
		let yellowMat: PBRMaterial | null = null;
		let whiteMat: PBRMaterial | null = null;
		loader.fill = (container, scene) => {
			const root = new Mesh('__root__', scene);
			const stripe = CreateBox('stripe', {}, scene);
			stripe.parent = root;
			yellowMat = new PBRMaterial('Pilot_COLOR.006', scene);
			yellowMat.albedoColor = new Color3(0.839, 0.745, 0.01);
			stripe.material = yellowMat;
			const hull = CreateBox('hull', {}, scene);
			hull.parent = root;
			whiteMat = new PBRMaterial('Aircraft_BASE_color.010', scene);
			whiteMat.albedoColor = new Color3(0.8, 0.8, 0.8);
			hull.material = whiteMat;
			container.meshes.push(root, stripe, hull);
		};
		// Single-player default: no accent plugin attached on swap.
		const swapSp = await game.loadCraft('battloid', createTransformView);
		swapSp();
		expect(craftAccentOf(yellowMat)).toBeNull();
		expect(craftAccentOf(whiteMat)).toBeNull();

		// Set multiplayer colour before swapping again: persists onto the swapped craft.
		game.setCraftColour('#2f6fe0');
		expect(craftAccentOf(yellowMat)).toBe('#2f6fe0');
		expect(craftAccentOf(whiteMat)).toBeNull();
		const swapMp = await game.loadCraft('battloid', createTransformView);
		swapMp();
		expect(craftAccentOf(yellowMat)).toBe('#2f6fe0');
		expect(craftAccentOf(whiteMat)).toBeNull();

		// Clearing back to null (e.g. abandoned join -> single player) restores original yellow.
		game.setCraftColour(null);
		expect(craftAccentOf(yellowMat)).toBeNull();
		game.scene.dispose();
	});
});

describe('the sun goes down on Earth (#4264, standard since #4344)', () => {
	it('runs by default on Earth, off only with ?sundown=off, and never outside Earth', async () => {
		const earth = await createScene(engine, undefined, { biome: 'earth', search: '' });
		expect(earth.sunDown).not.toBeNull();
		earth.scene.dispose();

		const off = await createScene(engine, undefined, { biome: 'earth', search: '?sundown=off' });
		expect(off.sunDown).toBeNull();
		off.scene.dispose();

		for (const biome of ['space', 'city'] as const) {
			const other = await createScene(engine, undefined, { biome, search: '' });
			expect(other.sunDown).toBeNull();
			other.scene.dispose();
		}
	});
});

describe('intruderLoads (#2395): which pages load the foe models', () => {
	it('always off the city; in it only with a foe to show', () => {
		expect(intruderLoads('space', '')).toBe(true);
		expect(intruderLoads('city', '?at=chase')).toBe(true);
		expect(intruderLoads('city', '?at=backtohull')).toBe(false);
		expect(intruderLoads('city', '?at=backtohull&shotgrab=12')).toBe(true);
		expect(intruderLoads('city', '?at=reach&shotgrab=0')).toBe(false);
	});

	it('never in the Earth town (#2889): nothing hunts there', () => {
		expect(intruderLoads('earth', '')).toBe(false);
		expect(intruderLoads('earth', '?at=chase')).toBe(false);
	});
});
