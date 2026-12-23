// A building's inside reaches the GPU over frames, never in one (#2704).
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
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
