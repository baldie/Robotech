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
import { SHUTTERS } from '../../core/city/shutters';
import { createPilot, PILOT, STAND_STILL } from '../../core/onfoot/pilot';
import { hasLift, liftFor, LIFTS, type Lift } from '../../core/city/lifts';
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

	function walk(stream: boolean, shutters = true) {
		const world = createFootWorld(layout, proxies, {
			stream: stream ? INTERIOR_STREAM : NO_STREAM
		});
		const cuts: (readonly DoorCut[])[] = [];
		const city: CityView = {
			meshes: [],
			stats: { triangles: 0, meshes: 0 },
			doors: (d) => cuts.push(d)
		};
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {
			stream,
			shutters
		});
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

	it('puts shut shutters in the street doors, opens the pilot’s as they come, and shuts it behind (#420)', () => {
		const { stage, at } = walk(true);
		const heard: { kind: string; d: number }[] = [];
		let most = 0;
		for (let d = 20; d >= 1; d -= 0.1) {
			stage.frame(at(d), 16);
			heard.push(...stage.sounds);
			most = Math.max(most, stage.shutters);
		}
		expect(most).toBeGreaterThan(1);
		expect(most).toBeLessThanOrEqual(SHUTTERS.max);
		const opened = heard.filter((h) => h.kind === 'open');
		expect(opened.length).toBeGreaterThanOrEqual(1);
		expect(opened[0]!.d).toBeLessThanOrEqual(SHUTTERS.open);
		expect(heard.some((h) => h.kind === 'close')).toBe(false);
		// Back out into the street: it comes down behind the pilot.
		for (let d = 1; d <= 12; d += 0.1) {
			stage.frame(at(d), 16);
			heard.push(...stage.sounds);
		}
		expect(heard.filter((h) => h.kind === 'close').length).toBe(opened.length);
		expect(scene.getMeshByName('Shutters')?.isEnabled()).toBe(true);
		// Back in the machine: none drawn.
		stage.frame(null, 16);
		expect(stage.shutters).toBe(0);
		expect(scene.getMeshByName('Shutters')?.isEnabled()).toBe(false);
		stage.dispose();
	});

	it('opens a lift at the pilot, offers its floors only in the car, and rides to the roof (#465, #571)', () => {
		const world = createFootWorld(layout, proxies, { stream: INTERIOR_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null);
		// A tall building with a way out onto its roof.
		let lift: Lift | null = null;
		for (let id = 0; id < layout.buildings.length && !lift; id++)
			if (hasLift(layout.buildings[id]!)) {
				const l = liftFor(layout, world.interior(id));
				if (l?.stops.at(-1)?.label === 'R') lift = l;
			}
		const ground = lift!.stops[0]!;
		const { door } = ground;
		// On the landing at its doors: they open, the box over them shows the floor, no panel yet.
		const m = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] as const;
		let pilot = createPilot(
			{ x: m[0] + door.out[0] * 0.8, y: ground.y, z: m[1] + door.out[1] * 0.8 },
			0
		);
		const heard: string[] = [];
		for (let i = 0; i < 40; i++) {
			stage.frame(pilot, 16);
			heard.push(...stage.sounds.map((s) => s.kind));
		}
		expect(stage.building).toBe(lift!.id);
		expect(heard).toContain('open');
		expect(stage.indicator).toBe('1');
		expect(stage.lift).toBeNull();
		// In the car: the panel offers every stop.
		pilot = createPilot({ x: ground.stand[0], y: ground.y, z: ground.stand[1] }, 0);
		for (let i = 0; i < 5; i++) stage.frame(pilot, 16);
		expect(stage.lift).toEqual({ labels: lift!.stops.map((s) => s.label), at: 0 });
		expect(scene.getMeshByName('Lift doors')?.isEnabled()).toBe(true);
		expect(scene.getMeshByName('Lifts')?.isEnabled()).toBe(true);
		// What lobbies.test takes out of the lobbies' cap for them.
		const tris = (name: string) => scene.getMeshByName(name)!.getTotalIndices() / 3;
		expect(tris('Lift doors') + tris('Lifts')).toBe(LIFTS.slots * LIFTS.trianglesPerSlot);
		// Not the floor it is on; then the roof.
		expect(stage.choose(0)).toBe(false);
		const roof = lift!.stops.length - 1;
		expect(stage.choose(roof)).toBe(true);
		expect(stage.lift).toBeNull();
		// The ride: the pilot held still, the panel away throughout, the box
		// counting the floors on a clear screen, then a dip and the move, once.
		const walking = { ...STAND_STILL, forward: 1 };
		let moved = 0;
		let darkest = 0;
		const counted: string[] = [];
		for (let i = 0; i < 500; i++) {
			const intent = stage.intent(walking);
			if (intent.warp) {
				moved++;
				pilot = createPilot(intent.warp, intent.warp.facing);
			} else if (stage.fade > 0 || i < 10) expect(intent.forward).toBe(0);
			stage.frame(pilot, 16);
			heard.push(...stage.sounds.map((s) => s.kind));
			darkest = Math.max(darkest, stage.fade);
			if (moved === 0) {
				expect(stage.lift).toBeNull();
				if (stage.fade === 0 && counted.at(-1) !== stage.indicator) counted.push(stage.indicator);
			}
		}
		expect(counted).toEqual(lift!.stops.map((s) => s.label));
		expect(moved).toBe(1);
		expect(darkest).toBe(1);
		expect(stage.fade).toBe(0);
		expect(heard).toContain('close');
		expect(pilot.position.y).toBe(lift!.stops[roof]!.y);
		// On the roof, stopped in the car: the doors open, the box says R, the panel offers the ride down.
		expect(stage.indicator).toBe('R');
		expect(stage.lift?.at).toBe(roof);
		expect(stage.intent(walking)).toBe(walking);
		stage.frame(null, 16);
		expect(stage.lift).toBeNull();
		expect(stage.indicator).toBe('');
		expect(scene.getMeshByName('Lift doors')?.isEnabled()).toBe(false);
		stage.dispose();
	});

	it('with ?elevators=off has no lift, and leaves the pilot’s stick alone', () => {
		const world = createFootWorld(layout, proxies, { stream: INTERIOR_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { lifts: false });
		let id = 0;
		while (!hasLift(layout.buildings[id]!)) id++;
		const s = liftFor(layout, world.interior(id))!.stops[0]!;
		const pilot = createPilot({ x: s.stand[0], y: s.y, z: s.stand[1] }, 0);
		for (let i = 0; i < 20; i++) stage.frame(pilot, 16);
		expect(stage.lift).toBeNull();
		expect(stage.choose(1)).toBe(false);
		expect(scene.getMeshByName('Lift doors')).toBeNull();
		stage.dispose();
	});

	it('with ?shutters=off draws none and sounds none', () => {
		const { stage, at } = walk(true, false);
		for (let d = 20; d >= 1; d -= 0.5) {
			stage.frame(at(d), 16);
			expect(stage.shutters).toBe(0);
			expect(stage.sounds).toEqual([]);
		}
		expect(scene.getMeshByName('Shutters')).toBeNull();
		stage.dispose();
	});
});
