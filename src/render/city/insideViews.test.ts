// A building's inside reaches the GPU over frames, never in one (#2704).
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { interiorFor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { NO_STREAM } from '../../core/city/stream';
import { createFootWorld } from '../../core/onfoot/world';
import { createInsideViews, viewsShare } from './insideViews';
import { createInteriorView } from './interiorView';
import { CITY_LOOK } from './looks';
import { precompile } from '../precompile';

const layout = macrossCity(5, { avenue: false, hull: false });
const proxies = cityProxies(layout);
// An ordinary building of a few floors.
const id = layout.buildings.findIndex(
	(b, k) => !b.prefab && interiorFor(layout, k).floors.length > 3
);

describe('the insides on screen, handed over a slice at a time (#2704)', () => {
	let engine: NullEngine;
	let scene: Scene;
	/** What went to the GPU since it was last emptied: each buffer's numbers. */
	let sent: number[][];
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		sent = [];
		for (const make of [
			'createVertexBuffer',
			'createDynamicVertexBuffer',
			'createIndexBuffer'
		] as const) {
			const real = engine[make].bind(engine) as (data: ArrayLike<number>) => never;
			vi.spyOn(engine, make).mockImplementation((data: unknown) => {
				sent.push(Array.from(data as ArrayLike<number>));
				return real(data as ArrayLike<number>);
			});
		}
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
		vi.restoreAllMocks();
	});

	const ours = () => scene.meshes.filter((m) => m.name.startsWith(`Interior ${id}`));

	function views() {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		world.interior(id);
		return createInsideViews(scene, world, CITY_LOOK, { street: true });
	}

	it('sends at most one buffer in a slice, shows nothing until it is whole, and sends the same rooms', () => {
		const v = views();
		// No time to spend: a frame is the one slice that always runs.
		const frame = () => v.frame(-1, [], 0, () => 0, Infinity, [id]);
		const all: number[][] = [];
		let most = 0;
		let frames = 0;
		for (; !v.drawn().has(id) && frames < 2000; frames++) {
			sent.length = 0;
			frame();
			most = Math.max(most, sent.length);
			all.push(...sent);
			// Its windows stay painted (`drawn`) for just as long as nothing of it draws.
			const on = ours().filter((m) => m.isEnabled()).length;
			expect(on).toBe(v.drawn().has(id) ? 2 : 0);
			expect(v.shown(id)).toBe(v.drawn().has(id));
		}
		expect(v.drawn().has(id)).toBe(true);
		expect(most).toBe(1);
		// Built whole, there and then: the same buffers.
		sent.length = 0;
		const whole = createInteriorView(
			scene,
			interiorFor(layout, id),
			layout.buildings[id]!,
			CITY_LOOK,
			{
				furnish: false,
				leaves: false,
				street: true
			}
		);
		expect(all.length).toBeGreaterThan(10);
		expect(all).toEqual(sent);
		whole.dispose();
		v.dispose();
	});

	it('leaves nothing behind when a building is let go of half made', () => {
		const v = views();
		const meshes = scene.meshes.length,
			materials = scene.materials.length;
		let most = 0;
		let slices = 0;
		while (!v.drawn().has(id)) {
			v.frame(-1, [], 0, () => 0, Infinity, [id]);
			slices++;
		}
		v.frame(-1, [], 0, () => 0, Infinity, []);
		// Let go of after each of the last slices, where it is handed over, up to the whole of it.
		for (let n = slices - 20; n <= slices; n++) {
			for (let k = 0; k < n; k++) v.frame(-1, [], 0, () => 0, Infinity, [id]);
			expect(v.drawn().has(id)).toBe(n === slices);
			most = Math.max(most, scene.meshes.length - meshes);
			v.frame(-1, [], 0, () => 0, Infinity, []);
			expect(scene.meshes.length, `after ${n} slices`).toBe(meshes);
			expect(scene.materials.length, `after ${n} slices`).toBe(materials);
		}
		expect(most).toBe(2);
		v.dispose();
	});

	it('keeps the views half a frame’s budget however long the stream took', () => {
		expect(viewsShare(2, 0.5)).toBe(1.5);
		expect(viewsShare(2, 9)).toBe(1);
	});
});

describe('the first inside compiles nothing in play (#2955)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		// The null engine never uploads a texture: call them in, so a material gets as far as its shader.
		vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
		vi.restoreAllMocks();
	});

	/** The shader programs the engine holds compiled now, by their source and defines. */
	const compiled = () =>
		Object.keys(
			(engine as unknown as { _compiledEffects: Record<string, unknown> })._compiledEffects
		);

	/** Builds `building`'s room the way flying near it does, and draws it once: what it compiled. */
	function firstDraw(v: ReturnType<typeof createInsideViews>, building: number): string[] {
		const before = new Set(compiled());
		for (let frames = 0; !v.drawn().has(building) && frames < 2000; frames++) {
			v.frame(-1, [], 0, () => 0, Infinity, [building]);
		}
		expect(v.drawn().has(building)).toBe(true);
		// Its first frame on screen: each mesh asks for its shader as it draws.
		for (const m of scene.meshes.filter((m) => m.name.startsWith(`Interior ${building}`))) {
			m.isReady(true);
		}
		return compiled().filter((k) => !before.has(k));
	}

	for (const street of [true, false]) {
		it(`compiles its room and glass behind the biome card (street panes ${street ? 'on' : 'off'})`, async () => {
			const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
			world.interior(id);
			// Made with the city, at load, as biome.ts makes them.
			const v = createInsideViews(scene, world, CITY_LOOK, { street });
			// The card's readiness pass (render/biomeReady): precompile, then the scene ready.
			precompile(scene);
			await scene.whenReadyAsync();
			expect(firstDraw(v, id).length, 'shader programs compiled on the first inside').toBe(0);
			v.dispose();
		});
	}

	it('compiles nothing for the next building after the first is let go of', async () => {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const other = layout.buildings.findIndex(
			(b, k) => k !== id && !b.prefab && interiorFor(layout, k).floors.length > 1
		);
		world.interior(id);
		world.interior(other);
		const v = createInsideViews(scene, world, CITY_LOOK, { street: true });
		precompile(scene);
		await scene.whenReadyAsync();
		firstDraw(v, id);
		// Flown away from: let go of, its materials with it.
		v.frame(-1, [], 0, () => 0, Infinity, []);
		expect(v.drawn().has(id)).toBe(false);
		expect(firstDraw(v, other).length, 'shader programs compiled on the next inside').toBe(0);
		v.dispose();
	});
});
