import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import type { LoadAssetContainerOptions } from '@babylonjs/core/Loading/sceneLoader';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKDROP_GROUP } from '../groups';
import { HULLS } from './fleet';
import { buildFleet, FleetPlugin, LOD_NAMES, prepareHero, prepareTemplates } from './hulls';
import { HULL_FAR, HULL_NEAR } from './index';
import { generateBattle, LOOKS } from './plan';

const importer = vi.hoisted(() => ({
	/** Stands in for the flagship's container load; an empty file when unset. */
	result: null as null | (() => Promise<AssetContainer>),
	/** Stands in for the downloaded hero model's load (#212); an empty file when unset. */
	hero: null as null | (() => Promise<AssetContainer>),
	/** The options the battle loaded the flagship with. */
	options: null as null | LoadAssetContainerOptions,
	/** Every url loaded, in order. */
	urls: [] as string[]
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (
		url: string,
		scene: Scene,
		options: LoadAssetContainerOptions
	) => {
		importer.urls.push(url);
		if (url.includes('/nupetiet/')) {
			if (importer.hero) return importer.hero();
			return inContainer(scene, [new Mesh(url, scene)]);
		}
		importer.options = options;
		if (!importer.result) return inContainer(scene, [new Mesh(url, scene)]);
		const container = await importer.result();
		// Run the battle's onParsed on the flagship's node list, as the glTF
		// loader would, and drop the level whose mesh it removed (#213 review).
		const onParsed = (options?.pluginOptions as { gltf?: { onParsed?: (d: unknown) => void } })
			?.gltf?.onParsed;
		if (onParsed) {
			const json = {
				nodes: [
					{ name: 'flagship lod0', mesh: 0 as number | undefined },
					{ name: 'flagship lod1', mesh: 1 as number | undefined }
				],
				materials: [{ normalTexture: {} }]
			};
			onParsed({ json });
			for (const node of json.nodes) {
				if (node.mesh !== undefined) continue;
				const dropped = container.meshes.find((m) => m.name === node.name);
				if (!dropped) continue;
				container.meshes.splice(container.meshes.indexOf(dropped), 1);
				dropped.dispose();
			}
		}
		return container;
	}
}));

/** Moves meshes, their materials and textures out of the scene into a container, as a container load leaves them. */
function inContainer(scene: Scene, meshes: Mesh[]): AssetContainer {
	const container = new AssetContainer(scene);
	for (const mesh of meshes) {
		scene.removeMesh(mesh);
		container.meshes.push(mesh);
		const material = mesh.material;
		if (material && !container.materials.includes(material)) {
			scene.removeMaterial(material);
			container.materials.push(material);
			for (const texture of material.getActiveTextures()) {
				scene.removeTexture(texture);
				container.textures.push(texture);
			}
		}
	}
	return container;
}

/** What the scene holds of the flagship file itself, rather than the hulls cloned from it. */
const flagshipLeft = (scene: Scene) =>
	scene.meshes.filter((m) => m.name === '__root__' || m.name.includes('flagship lod'));

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', Vector3.Zero(), scene);
});
afterEach(() => {
	importer.result = null;
	importer.hero = null;
	importer.options = null;
	importer.urls = [];
	scene.dispose();
	engine.dispose();
});

/** Stands in for the loaded glTF: a root with both levels of detail under it. */
function fakeFlagship(): Mesh[] {
	const root = new Mesh('__root__', scene);
	const material = new PBRMaterial('flagship hull', scene);
	material.bumpTexture = new Texture(null, scene);
	const lods = LOD_NAMES.map((name) => {
		const box = CreateBox(name, { width: 4024, height: 700, depth: 570 }, scene);
		box.parent = root;
		box.material = material;
		return box;
	});
	return [root, ...lods];
}

/**
 * Stands in for the downloaded hero model (#212): a root and three parts under
 * it, its length along the loaded file's Z, one shared material.
 */
function fakeHero(): Mesh[] {
	const root = new Mesh('__root__', scene);
	const material = new PBRMaterial('neptunian', scene);
	// The first part, at the bow (glTF and loaded -Z), is the tallest: the jaws.
	const parts = [-1341, 0, 1341].map((z, i) => {
		const height = i === 0 ? 500 : 340;
		const box = CreateBox(`Circle.00${i}_neptunian_0`, { width: 300, height, depth: 1341 }, scene);
		box.position.z = z;
		box.parent = root;
		box.material = material;
		return box;
	});
	return [root, ...parts];
}

const options = {
	look: HULLS.a,
	lowPower: false,
	near: HULL_NEAR,
	far: HULL_FAR,
	hazeColor: [0.06, 0.09, 0.13] as [number, number, number],
	hazeMax: 0.4
};

describe('prepareTemplates', () => {
	it('keeps both levels of detail, hidden in the backdrop group, and drops the rest', () => {
		const meshes = fakeFlagship();
		const templates = prepareTemplates(meshes)!;
		expect([templates.full!.name, templates.light.name]).toEqual(
			LOD_NAMES.map((n) => `battle ${n}`)
		);
		for (const t of [templates.full!, templates.light]) {
			expect(t.parent).toBeNull();
			expect(t.isEnabled()).toBe(false);
			expect(t.renderingGroupId).toBe(BACKDROP_GROUP);
		}
		expect(meshes[0]!.isDisposed()).toBe(true);
	});

	it('makes do with the light model alone, as a low-power load leaves it', () => {
		const [root, , light] = fakeFlagship();
		const templates = prepareTemplates([root!, light!])!;
		expect(templates.full).toBeNull();
		expect(templates.light).toBe(light);
	});

	it('gives up on a file without them, disposing what it loaded', () => {
		const stray = new Mesh('/assets/flagship/slice/scene.gltf', scene);
		expect(prepareTemplates([stray])).toBeNull();
		expect(stray.isDisposed()).toBe(true);
	});
});

describe('prepareHero', () => {
	it('merges the model into one hidden template, bow turned to +X, and drops the rest (#212)', () => {
		const meshes = fakeHero();
		const hero = prepareHero(meshes)!;
		expect(hero.name).toBe('battle hero');
		expect(hero.parent).toBeNull();
		expect(hero.isEnabled()).toBe(false);
		expect(hero.renderingGroupId).toBe(BACKDROP_GROUP);
		expect(hero.material).toBeInstanceOf(PBRMaterial);
		const extent = hero.getBoundingInfo().boundingBox.extendSize;
		// Its length, 4,023 m, now lies along the fleet's bow axis.
		expect(extent.x * 2).toBeCloseTo(4023, 0);
		expect(extent.y * 2).toBeCloseTo(500, 0);
		expect(extent.z * 2).toBeCloseTo(300, 0);
		for (const m of meshes) expect(m.isDisposed()).toBe(true);
	});

	it('puts the bow, the loaded file’s -Z end, at +X (#213 review)', () => {
		const hero = prepareHero(fakeHero())!;
		const positions = hero.getVerticesData('position')!;
		const jaws: number[] = [];
		for (let i = 0; i < positions.length; i += 3) {
			if (Math.abs(positions[i + 1]!) > 200) jaws.push(positions[i]!);
		}
		expect(jaws.length).toBeGreaterThan(0);
		for (const x of jaws) expect(x).toBeGreaterThan(600);
	});

	it('gives up on a file without geometry, disposing what it loaded', () => {
		const stray = new Mesh('/assets/nupetiet/slice/scene.gltf', scene);
		expect(prepareHero([stray])).toBeNull();
		expect(stray.isDisposed()).toBe(true);
	});
});

describe('buildFleet', () => {
	it('places one lit hull per planned ship, heroes at full detail, each with its depth slice', () => {
		const plan = generateBattle(LOOKS.d);
		const { full, light } = prepareTemplates(fakeFlagship())!;
		const ships = buildFleet(plan, { full, light }, options);
		expect(ships).toHaveLength(plan.ships.length);
		for (const [i, ship] of ships.entries()) {
			expect(ship.name).toMatch(/^battle hull/);
			expect(ship.infiniteDistance).toBe(true);
			expect(ship.renderingGroupId).toBe(BACKDROP_GROUP);
			expect(ship.isPickable).toBe(false);
			expect(ship.isEnabled()).toBe(true);
			expect(ship.geometry).toBe((plan.ships[i]!.hero ? full! : light).geometry);
			const plugin = ship.material!.pluginManager!.getPlugin<FleetPlugin>('FleetSlice')!;
			const [, , near, far] = plugin.slice;
			expect(near).toBeGreaterThanOrEqual(HULL_NEAR - 1e-6);
			expect(far).toBeLessThanOrEqual(HULL_FAR + 1e-6);
			expect(plugin.haze[3]).toBeCloseTo(plan.ships[i]!.haze * 0.4);
		}
		expect(() => scene.render()).not.toThrow();
	});

	it('draws only the light model, and frees the full one, on a low-power device', () => {
		const plan = generateBattle(LOOKS.c);
		const { full, light } = prepareTemplates(fakeFlagship())!;
		const ships = buildFleet(plan, { full, light }, { ...options, lowPower: true });
		for (const ship of ships) expect(ship.geometry).toBe(light.geometry);
		expect(full!.isDisposed()).toBe(true);
		expect((light.material as PBRMaterial).bumpTexture).toBeNull();
	});

	it('builds every ship from the light model when the full one was never loaded', () => {
		const plan = generateBattle(LOOKS.c);
		const [root, , light] = fakeFlagship();
		const ships = buildFleet(plan, prepareTemplates([root!, light!])!, options);
		expect(ships).toHaveLength(plan.ships.length);
		for (const ship of ships) expect(ship.geometry).toBe(light!.geometry);
	});

	it('draws the heroes from the downloaded model and the rest from the light hull (#212)', () => {
		const plan = generateBattle(LOOKS.d);
		const { full, light } = prepareTemplates(fakeFlagship())!;
		const hero = prepareHero(fakeHero())!;
		const ships = buildFleet(plan, { full, light, hero }, { ...options, look: HULLS.n });
		expect(plan.ships.some((s) => s.hero)).toBe(true);
		for (const [i, ship] of ships.entries()) {
			const isHero = plan.ships[i]!.hero === true;
			expect(ship.geometry).toBe((isHero ? hero : light).geometry);
			const plugin = ship.material!.pluginManager!.getPlugin<FleetPlugin>('FleetSlice')!;
			// Its own paint: no recolour.
			expect(plugin.paint[3]).toBe(0);
			if (isHero) expect(ship.material!.name).toMatch(/hero/);
		}
		// Nothing is drawn from the full generated hull, so it is freed.
		expect(full!.isDisposed()).toBe(true);
		expect(() => scene.render()).not.toThrow();
	});

	it('recolours the heroes to the grey-green of #163 for ?hulls=ng', () => {
		const plan = generateBattle(LOOKS.c);
		const { full, light } = prepareTemplates(fakeFlagship())!;
		const hero = prepareHero(fakeHero())!;
		const ships = buildFleet(plan, { full, light, hero }, { ...options, look: HULLS.ng });
		const heroShip = ships[plan.ships.findIndex((s) => s.hero)]!;
		const plugin = heroShip.material!.pluginManager!.getPlugin<FleetPlugin>('FleetSlice')!;
		expect(plugin.paint).toEqual([...HULLS.ng.heroPaint!, 1]);
		expect(() => scene.render()).not.toThrow();
	});

	it('falls back to the generated hull for the heroes when the downloaded one is missing', () => {
		const plan = generateBattle(LOOKS.c);
		const { full, light } = prepareTemplates(fakeFlagship())!;
		const ships = buildFleet(plan, { full, light, hero: null }, { ...options, look: HULLS.n });
		const i = plan.ships.findIndex((s) => s.hero);
		expect(ships[i]!.geometry).toBe(full!.geometry);
	});

	it('takes the paint candidate as a tint', () => {
		const plan = generateBattle(LOOKS.a);
		const ships = buildFleet(plan, prepareTemplates(fakeFlagship())!, {
			...options,
			look: HULLS.b
		});
		const albedo = (ships[0]!.material as PBRMaterial).albedoColor;
		expect([albedo.r, albedo.g, albedo.b]).toEqual([...HULLS.b.tint]);
	});
});

describe('loadBattle', () => {
	const shipsIn = (scene: Scene) => scene.meshes.filter((m) => m.name.startsWith('battle hull'));
	const flatIn = (scene: Scene) =>
		scene.meshes.filter((m) => m.name === 'battle ships' && !m.isDisposed());

	it('shows the flat silhouettes at once, before the model arrives (#155 review)', async () => {
		importer.result = () => new Promise(() => {});
		const { loadBattle } = await import('./index');
		loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(flatIn(scene)).toHaveLength(1);
		expect(shipsIn(scene)).toHaveLength(0);
	});

	it('swaps the silhouettes for the 3D hulls once the model is in', async () => {
		importer.result = async () => inContainer(scene, fakeFlagship());
		const { loadBattle } = await import('./index');
		const plan = generateBattle(LOOKS.c);
		const battle = loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(await battle.hulls).toBe(true);
		expect(shipsIn(scene)).toHaveLength(plan.ships.length);
		expect(flatIn(scene)).toHaveLength(0);
		expect(flagshipLeft(scene).filter((m) => m.isEnabled())).toHaveLength(0);
		expect(scene.meshes.some((m) => m.name === '__root__')).toBe(false);
	});

	it('keeps the flat silhouettes when the model has no hulls in it', async () => {
		const { loadBattle } = await import('./index');
		const battle = loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(await battle.hulls).toBe(false);
		expect(flatIn(scene)).toHaveLength(1);
		expect(shipsIn(scene)).toHaveLength(0);
		expect(scene.meshes.some((m) => m.name.includes('flagship'))).toBe(false);
	});

	it('leaves nothing of the model behind when the load fails after its meshes exist (#155 review)', async () => {
		importer.result = async () => {
			inContainer(scene, fakeFlagship());
			throw new Error('texture failed');
		};
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { loadBattle } = await import('./index');
		const battle = loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(await battle.hulls).toBe(false);
		expect(flagshipLeft(scene)).toHaveLength(0);
		expect(flatIn(scene)).toHaveLength(1);
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	it('disposes the loaded file when building the fleet fails', async () => {
		importer.result = async () => {
			const meshes = fakeFlagship();
			for (const m of meshes) m.material = null;
			return inContainer(scene, meshes);
		};
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { loadBattle } = await import('./index');
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.a }).hulls).toBe(false);
		expect(flagshipLeft(scene)).toHaveLength(0);
		expect(flatIn(scene)).toHaveLength(1);
		warn.mockRestore();
	});

	it('on a low-power device, never decodes the full model or fetches the normal map', async () => {
		importer.result = async () => {
			const [root, , light] = fakeFlagship();
			return inContainer(scene, [root!, light!]);
		};
		const { loadBattle } = await import('./index');
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.a, lowPower: true }).hulls).toBe(true);
		const onParsed = (
			importer.options?.pluginOptions as { gltf?: { onParsed?: (d: unknown) => void } }
		)?.gltf?.onParsed;
		expect(onParsed).toBeTypeOf('function');
		const json = {
			nodes: [
				{ name: 'flagship' },
				{ name: 'flagship lod0', mesh: 0 },
				{ name: 'flagship lod1', mesh: 1 }
			],
			materials: [{ normalTexture: { index: 1 }, pbrMetallicRoughness: {} }]
		};
		onParsed!({ json });
		expect(json.nodes[1]).not.toHaveProperty('mesh');
		expect(json.nodes[2]).toHaveProperty('mesh', 1);
		expect(json.materials[0]).not.toHaveProperty('normalTexture');
	});

	it('loads the whole file on a desktop', async () => {
		const { loadBattle } = await import('./index');
		await loadBattle(scene, LOOKS.c, { hulls: HULLS.a }).hulls;
		expect(
			(importer.options?.pluginOptions as { gltf?: { onParsed?: unknown } })?.gltf?.onParsed
		).toBeUndefined();
	});

	it('loads the downloaded model for the heroes, and never decodes the full generated hull (#212)', async () => {
		importer.result = async () => inContainer(scene, fakeFlagship());
		importer.hero = async () => inContainer(scene, fakeHero());
		const { loadBattle } = await import('./index');
		const plan = generateBattle(LOOKS.c);
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.n }).hulls).toBe(true);
		expect(importer.urls).toContain('/assets/nupetiet/slice/scene.gltf');
		const heroes = shipsIn(scene).filter((m) => m.geometry && m.material?.name.includes('hero'));
		expect(heroes).toHaveLength(plan.ships.filter((s) => s.hero).length);
		const onParsed = (
			importer.options?.pluginOptions as { gltf?: { onParsed?: (d: unknown) => void } }
		)?.gltf?.onParsed;
		const json = {
			nodes: [
				{ name: 'flagship lod0', mesh: 0 },
				{ name: 'flagship lod1', mesh: 1 }
			],
			materials: [{ normalTexture: { index: 1 } }]
		};
		onParsed!({ json });
		expect(json.nodes[0]).not.toHaveProperty('mesh');
		// On a desktop the light hull keeps its relief.
		expect(json.materials[0]).toHaveProperty('normalTexture');
		expect(scene.meshes.some((m) => m.name.startsWith('Circle'))).toBe(false);
	});

	it('loads the low-power form of the downloaded model on a low-power device', async () => {
		importer.result = async () => inContainer(scene, fakeFlagship());
		importer.hero = async () => inContainer(scene, fakeHero());
		const { loadBattle } = await import('./index');
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.n, lowPower: true }).hulls).toBe(true);
		expect(importer.urls).toContain('/assets/nupetiet/lite/scene.gltf');
		expect(importer.urls).not.toContain('/assets/nupetiet/slice/scene.gltf');
	});

	it('falls back to the light hull for the heroes when the downloaded model fails, by design', async () => {
		// The full flagship is never decoded when the downloaded model is wanted,
		// so the loads run side by side; the price is a light-hull fallback.
		importer.result = async () => inContainer(scene, fakeFlagship());
		importer.hero = () => Promise.reject(new Error('404'));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { loadBattle } = await import('./index');
		const plan = generateBattle(LOOKS.c);
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.n }).hulls).toBe(true);
		const ships = shipsIn(scene) as Mesh[];
		expect(ships).toHaveLength(plan.ships.length);
		const light = scene.getMeshByName('battle flagship lod1') as Mesh;
		for (const ship of ships) expect(ship.geometry).toBe(light.geometry);
		expect(scene.getMeshByName('battle flagship lod0')).toBeNull();
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	it('does not let a stalled hero request hold the fleet, and frees it if it lands late (#213 review)', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			importer.result = async () => inContainer(scene, fakeFlagship());
			let land: (c: AssetContainer) => void = () => {};
			importer.hero = () => new Promise((resolve) => (land = resolve));
			const { loadBattle, HERO_WAIT_MS } = await import('./index');
			const plan = generateBattle(LOOKS.c);
			let done: boolean | null = null;
			void loadBattle(scene, LOOKS.c, { hulls: HULLS.n }).hulls.then((v) => (done = v));
			await vi.advanceTimersByTimeAsync(HERO_WAIT_MS - 100);
			expect(done).toBeNull();
			await vi.advanceTimersByTimeAsync(200);
			expect(done).toBe(true);
			expect(shipsIn(scene)).toHaveLength(plan.ships.length);
			land(inContainer(scene, fakeHero()));
			await vi.advanceTimersByTimeAsync(0);
			const late = scene.meshes.filter((m) => m.name === 'battle hero' && !m.isDisposed());
			expect(late).toHaveLength(0);
			expect(scene.meshes.some((m) => m.name.startsWith('Circle'))).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it('frees the hero model when the flagship load fails (#213 review)', async () => {
		importer.result = () => Promise.reject(new Error('flagship 404'));
		importer.hero = async () => inContainer(scene, fakeHero());
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { loadBattle } = await import('./index');
		expect(await loadBattle(scene, LOOKS.c, { hulls: HULLS.n }).hulls).toBe(false);
		await new Promise((r) => setTimeout(r, 0));
		expect(scene.meshes.filter((m) => m.name === 'battle hero' && !m.isDisposed())).toHaveLength(0);
		expect(scene.meshes.some((m) => m.name.startsWith('Circle'))).toBe(false);
		warn.mockRestore();
	});

	it('never fetches the downloaded model for a battle without heroes', async () => {
		importer.result = async () => inContainer(scene, fakeFlagship());
		const { loadBattle } = await import('./index');
		expect(await loadBattle(scene, LOOKS.a, { hulls: HULLS.n }).hulls).toBe(true);
		expect(importer.urls.some((u) => u.includes('nupetiet'))).toBe(false);
	});

	it('builds flat hulls without loading anything for ?hulls=flat', async () => {
		importer.result = () => Promise.reject(new Error('should not load'));
		const { loadBattle } = await import('./index');
		const battle = loadBattle(scene, LOOKS.c, { hulls: HULLS.flat });
		expect(await battle.hulls).toBe(false);
		expect(importer.options).toBeNull();
		expect(flatIn(scene)).toHaveLength(1);
	});
});
