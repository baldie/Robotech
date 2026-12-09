import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import type { StreetDoor } from '../../core/city/interior';
import { INTERIOR_STREAM, NO_STREAM } from '../../core/city/stream';
import { createPilot, PILOT } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import { createFootStage } from './footStage';
import type { CityView, DoorCut } from './index';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

const layout = macrossCity(5);
const proxies = cityProxies(layout);

/** A street door with the most other buildings' lots within the stream's reach. */
function busyDoor() {
	const world = createFootWorld(layout, proxies);
	let best: { id: number; door: StreetDoor; n: number } | null = null;
	for (let id = 0; id < layout.buildings.length; id += 7) {
		const door = world.interior(id).doors.find((d) => d.street);
		if (!door || door.y0 > 1) continue;
		const x = (door.a[0] + door.b[0]) / 2,
			z = (door.a[1] + door.b[1]) / 2;
		const n = layout.buildings.filter((_, k) => world.interiors.lotDistance(k, x, z) < 30).length;
		if (!best || n > best.n) best = { id, door, n };
	}
	return best!;
}

describe('the foot stage, streaming insides (#410)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	const interiors = () =>
		new Set(
			scene.meshes
				.map((m) => /^Interior (\d+)$/.exec(m.name)?.[1])
				.filter((s): s is string => !!s)
				.map(Number)
		);

	function walk(stream: boolean) {
		const world = createFootWorld(layout, proxies, {
			stream: stream ? INTERIOR_STREAM : NO_STREAM
		});
		const cuts: (readonly DoorCut[])[] = [];
		const city: CityView = {
			meshes: [],
			stats: { triangles: 0, meshes: 0 },
			doors: (d) => cuts.push(d)
		};
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { stream });
		const { id, door } = busyDoor();
		const mx = (door.a[0] + door.b[0]) / 2,
			mz = (door.a[1] + door.b[1]) / 2;
		const at = (d: number) =>
			createPilot({ x: mx + door.out[0] * d, y: door.y0, z: mz + door.out[1] * d }, 0);
		return { world, stage, cuts, id, door, at };
	}

	it('builds the insides round the pilot over frames, opens their doors, and lets them go at range', () => {
		const { world, stage, cuts, id, door, at } = walk(true);
		// Walk up to the door from 20 m out, a frame at a time.
		for (let d = 20; d >= 1; d -= 0.1) stage.frame(at(d), 16);
		expect(stage.building).toBe(id);
		expect(world.interiors.held()).toContain(id);
		expect(world.interiors.size).toBeGreaterThan(1);
		const shown = interiors();
		expect(shown.has(id)).toBe(true);
		expect(shown.size).toBeGreaterThan(1);
		// The pilot's own door is cut first; the lobbies drawn, their doors cut too.
		const last = cuts.at(-1)!;
		expect(last[0]).toEqual(door);
		expect(last.length).toBe(Math.min(shown.size, 4));
		// Far away: everything let go.
		stage.frame(at(400), 16);
		for (const k of shown) expect(interiors().has(k)).toBe(false);
		for (const k of shown) expect(world.interiors.has(k)).toBe(false);
		stage.dispose();
	});

	it('with ?interiors=off draws only the building at hand, at once, as before', () => {
		const { world, stage, cuts, id, door, at } = walk(false);
		// One building's inside at most, wherever the pilot is.
		for (let d = 40; d >= 1; d -= 0.5) {
			stage.frame(at(d), 16);
			expect(interiors().size).toBeLessThanOrEqual(1);
			expect(cuts.at(-1)!.length).toBeLessThanOrEqual(1);
		}
		expect(stage.building).toBe(id);
		expect([...interiors()]).toEqual([id]);
		expect(cuts.at(-1)).toEqual([door]);
		expect(world.interiors.pending).toBe(0);
		stage.dispose();
	});
});
