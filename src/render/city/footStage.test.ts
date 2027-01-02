import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import type { StreetDoor } from '../../core/city/interior';
import { ALL_INTERIORS, drawnAround, INTERIOR_STREAM, NO_STREAM } from '../../core/city/stream';
import { SHUTTERS, shutterKey } from '../../core/city/shutters';
import { createPilot, lookFrom, PILOT, STAND_STILL } from '../../core/onfoot/pilot';
import { CAR_GROUP, WORLD_GROUP } from '../groups';
import { hasLift, liftFor, LIFTS, type Lift } from '../../core/city/lifts';
import { createFootWorld } from '../../core/onfoot/world';
import { createLifts, rideLift } from '../../core/onfoot/lift';
import { buttonCentre, buttonPanel } from '../../core/city/liftButtons';
import { seatSpot } from '../../core/drive/drive';
import { createFootStage } from './footStage';
import type { StreamPoint } from './interiorFocus';
import { pilotCaster } from '../casters';
import { ALL_FAST_LOW_POWER, ALL_HIGH, createAllInsides } from './allInsides';
import type { CityView, DoorCut } from './index';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

// The grid city (#664's avenue off): the buildings and spots below were picked in it.
const layout = macrossCity(5, { avenue: false, hull: false });
const proxies = cityProxies(layout);

/**
 * A clock that moves on by `tick` ms each time it is read, never by the wall
 * (#817): what a frame's budget builds is then the same on a busy machine as
 * on an idle one.
 */
function fakeClock(tick = 1) {
	let t = 0;
	return () => (t += tick);
}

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

	// Drawn: a lobby over the triangles' cap is built but hidden (insideViews fitLobbies).
	const interiors = () =>
		new Set(
			scene.meshes
				.filter((m) => m.isEnabled())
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
		// Off (#650): the panes are seen from the room only; the city's painted glass is the street's.
		expect(scene.getMeshByName(`Interior ${id} glass`)?.material?.backFaceCulling).toBe(true);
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

	it('with every building inside (#629) draws them whole round the pilot and the Veritech, and clears their windows', () => {
		const tuning = ALL_INTERIORS.desktop;
		const world = createFootWorld(layout, proxies, { stream: tuning });
		const seen: ReadonlySet<number>[] = [];
		const city: CityView = {
			meshes: [],
			stats: { triangles: 0, meshes: 0 },
			doors: () => {},
			seeInto: (ids) => seen.push(new Set(ids))
		};
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, { now: fakeClock() });
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { all });
		const { id, door } = busyDoor();
		const x = (door.a[0] + door.b[0]) / 2 + door.out[0] * 3,
			z = (door.a[1] + door.b[1]) / 2 + door.out[1] * 3;
		// From the Veritech on the street: every held inside in reach, drawn whole, built over frames.
		// Framed until the stream has nothing waiting and the views have caught up with it (#817):
		// how many frames that takes is the clock's business, not the check's.
		const behind = () =>
			drawnAround(world.interiors, layout, x, z, tuning.drop).some(
				(k) => !all.views.drawn().has(k)
			);
		for (let i = 0; i < 400 && (world.interiors.pending || behind() || i < 2); i++)
			all.frame(x, 10, z, 1000);
		all.frame(x, 10, z, 1000);
		const near = layout.buildings
			.map((_, k) => k)
			.filter((k) => world.interiors.lotDistance(k, x, z) <= tuning.load);
		expect(near.length).toBeGreaterThan(5);
		for (const k of near) expect(interiors().has(k), `building ${k}`).toBe(true);
		// Every floor: the room's skeleton is the whole inside, not a lobby.
		expect(all.views.drawn()).toEqual(new Set(near));
		expect(seen.at(-1)).toEqual(new Set(near));
		// Their windows left clear, but never empty (#650): each one's pane, drawn
		// from the street side too, is the glass in front of the rooms.
		for (const k of near) {
			const glass = scene.meshes.find((m) => m.name === `Interior ${k} glass`);
			expect(glass?.isEnabled(), `building ${k}'s panes`).toBe(true);
			expect(glass!.getTotalIndices()).toBeGreaterThan(0);
			expect(glass!.material?.backFaceCulling, `building ${k}'s panes from the street`).toBe(false);
		}
		// The pilot out at the door: the same insides, none rebuilt, the one at hand among them.
		const before = new Set(scene.meshes.filter((m) => /^Interior \d+$/.test(m.name)));
		const pilot = createPilot({ x, y: door.y0, z }, 0);
		for (let i = 0; i < 30; i++) stage.frame(pilot, 16);
		expect(stage.building).toBe(id);
		const kept = scene.meshes.filter((m) => before.has(m));
		expect(kept.length).toBeGreaterThan(near.length / 2);
		// Back in: putting the pilot away keeps them all.
		stage.frame(null, 16);
		all.frame(x, 10, z, 1000);
		for (const k of near) expect(interiors().has(k)).toBe(true);
		// High over the city: nothing new brought in.
		all.frame(x + 2000, ALL_HIGH + 50, z, 1000);
		expect(world.interiors.pending).toBe(0);
		// The stage gone with the city left behind: nothing drawn, every window painted.
		stage.dispose();
		expect(interiors().size).toBe(0);
		expect(seen.at(-1)?.size).toBe(0);
	});

	it('with every building inside on low power builds nothing new while the fighter races past (#629)', () => {
		const tuning = ALL_INTERIORS.lowPower;
		const world = createFootWorld(layout, proxies, { stream: tuning });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 } };
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, {
			lowPower: true,
			now: fakeClock()
		});
		const { door } = busyDoor();
		const x = (door.a[0] + door.b[0]) / 2,
			z = (door.a[1] + door.b[1]) / 2;
		all.frame(x, 10, z, 2);
		const built = world.interiors.built;
		// 300 m on in the same instant: far faster than ALL_FAST_LOW_POWER.
		expect(300 / 0.05).toBeGreaterThan(ALL_FAST_LOW_POWER);
		for (let i = 1; i <= 5; i++) all.frame(x + 300 * i, 10, z, 2);
		expect(world.interiors.built).toBe(built);
		// Slowed down again, it builds on.
		for (let i = 0; i < 20; i++) all.frame(x + 1500, 10, z, 2);
		expect(world.interiors.built).toBeGreaterThan(built);
		all.dispose();
	});

	it('on low power finishes the inside it had begun when the fighter speeds up (#2704)', () => {
		const tuning = ALL_INTERIORS.lowPower;
		const world = createFootWorld(layout, proxies, { stream: tuning });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 } };
		let t = 0;
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, {
			lowPower: true,
			now: () => t
		});
		const { id, door } = busyDoor();
		const x = (door.a[0] + door.b[0]) / 2,
			z = (door.a[1] + door.b[1]) / 2;
		world.interior(id);
		// No budget: each frame is the one slice that always runs.
		const frame = (dx: number) => {
			t += 16;
			all.frame(x + dx, 10, z, 0);
		};
		for (let i = 0; i < 3; i++) frame(0);
		const begun = layout.buildings.findIndex((_, k) => all.views.started(k));
		expect(begun).toBeGreaterThanOrEqual(0);
		// To and fro, 2 m a frame: 125 m/s.
		for (let i = 0; i < 2000 && all.views.started(begun); i++) frame(i % 2 ? 0 : 2);
		expect(all.views.drawn()).toEqual(new Set([begun]));
		// And nothing else is begun at that speed.
		for (let i = 0; i < 50; i++) frame(i % 2 ? 2 : 0);
		expect(all.views.drawn()).toEqual(new Set([begun]));
		all.dispose();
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

	it('takes each doorway it draws a shutter in over from the far doors, whole, and gives it back (#923)', () => {
		const world = createFootWorld(layout, proxies, { stream: INTERIOR_STREAM });
		const told: ReadonlySet<string>[] = [];
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {
			farDoors: { near: (keys) => told.push(keys) }
		});
		const { door } = busyDoor();
		const mx = (door.a[0] + door.b[0]) / 2,
			mz = (door.a[1] + door.b[1]) / 2;
		const at = (d: number) =>
			createPilot({ x: mx + door.out[0] * d, y: door.y0, z: mz + door.out[1] * d }, 0);
		for (let d = 20; d >= 1; d -= 0.1) {
			stage.frame(at(d), 16);
			// The far doors leave out exactly the doorways the shutters draw.
			expect(told.at(-1)!.size).toBe(stage.shutters);
		}
		expect(told.at(-1)!.has(shutterKey(door))).toBe(true);
		// Drawn whole, never faded in: the far door was already there.
		const colors = scene.getMeshByName('Shutters')!.getVerticesData('color')!;
		for (let v = 0; v < stage.shutters * 8; v++) expect(colors[v * 4 + 3]).toBe(1);
		// Back in the machine: every far door again.
		stage.frame(null, 16);
		expect(told.at(-1)!.size).toBe(0);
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

	/** A tall building's lift with a way out onto its roof, and a stage to ride it on. */
	function liftStage() {
		const world = createFootWorld(layout, proxies, { stream: INTERIOR_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
		const lifts = createLifts(world);
		let lift: Lift | null = null;
		for (let id = 0; id < layout.buildings.length && !lift; id++)
			if (hasLift(layout.buildings[id]!)) {
				const l = liftFor(layout, world.interior(id));
				if (l?.stops.at(-1)?.label === 'R') lift = l;
			}
		const ground = lift!.stops[0]!;
		/** The pilot at (x, z) on `s`'s floor, looking until the reticle rests on button `want` (or at its middle). */
		const aimAt = (s: typeof ground, at: { x: number; z: number }, want: number) => {
			const panel = buttonPanel(lift!, lift!.stops.indexOf(s));
			const [bx, by, bz] = buttonCentre(panel, want);
			let yaw = Math.atan2(bx - at.x, bz - at.z);
			let pitch = 0;
			let pilot = createPilot({ x: at.x, y: s.y, z: at.z }, yaw);
			for (let k = 0; k < 12; k++) {
				pilot = { ...pilot, yaw, pitch };
				let view = null;
				for (let i = 0; i < 20; i++) view = stage.frame(pilot, 16);
				const { eye, target } = view!;
				const dx = target.x - eye.x,
					dy = target.y - eye.y,
					dz = target.z - eye.z;
				const wx = bx - eye.x,
					wy = by - eye.y,
					wz = bz - eye.z;
				yaw += Math.atan2(wx, wz) - Math.atan2(dx, dz);
				pitch += Math.atan2(wy, Math.hypot(wx, wz)) - Math.atan2(dy, Math.hypot(dx, dz));
			}
			return pilot;
		};
		return { stage, lifts, lift: lift!, ground, roof: lift!.stops.length - 1, aimAt };
	}

	it('opens a lift at the pilot, and takes the reticle on its buttons only in the car (#465, #571, #577)', () => {
		const { stage, lift, ground, roof, aimAt } = liftStage();
		const { door } = ground;
		// On the landing at its doors, looking at the panel through them: they
		// open, the box over them shows the floor, and the buttons take nothing.
		const m = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] as const;
		const landing = { x: m[0] + door.out[0] * 1.2, z: m[1] + door.out[1] * 1.2 };
		const pilot = createPilot({ x: landing.x, y: ground.y, z: landing.z }, ground.facing + Math.PI);
		const heard: string[] = [];
		// The arrival chime (#867): where each rang, by the floor of its doors.
		const chimed: number[] = [];
		const chime = () => chimed.push(...stage.chimes.map((c) => c.at.y));
		for (let i = 0; i < 40; i++) {
			stage.frame(pilot, 16);
			heard.push(...stage.sounds.map((s) => s.kind));
			chime();
		}
		expect(stage.building).toBe(lift.id);
		expect(heard).toContain('open');
		// Called: the doors open on the pilot's floor, and it rings once, there.
		expect(chimed).toHaveLength(1);
		expect(chimed[0]).toBeCloseTo(ground.door.y0 + (ground.door.y1 - ground.door.y0) / 2, 6);
		expect(stage.indicator).toBe('1');
		expect(stage.inCar).toBe(-1);
		expect(stage.aimed).toBe(-1);
		// In the car, the reticle on the roof's button: it is aimed at.
		const inCar = { x: ground.stand[0], z: ground.stand[1] };
		aimAt(ground, inCar, roof);
		expect(stage.inCar).toBe(0);
		expect(stage.aimed).toBe(roof);
		expect(scene.getMeshByName('Lift doors')?.isEnabled()).toBe(true);
		expect(scene.getMeshByName('Lifts')?.isEnabled()).toBe(true);
		expect(scene.getMeshByName('Lift buttons')?.isEnabled()).toBe(true);
		// What lobbies.test takes out of the lobbies' cap for them.
		const tris = (name: string) => scene.getMeshByName(name)!.getTotalIndices() / 3;
		expect(tris('Lift doors') + tris('Lifts')).toBe(LIFTS.slots * LIFTS.trianglesPerSlot);
		expect(tris('Lift buttons')).toBe(2);
		// The car's own floor's button is never aimed at, so never rides.
		aimAt(ground, inCar, 0);
		expect(stage.aimed).toBe(-1);
		expect(stage.inCar).toBe(0);
		stage.frame(null, 16);
		expect(stage.inCar).toBe(-1);
		expect(stage.indicator).toBe('');
		expect(scene.getMeshByName('Lift doors')?.isEnabled()).toBe(false);
		expect(scene.getMeshByName('Lift buttons')?.isEnabled()).toBe(false);
		stage.dispose();
	});

	it('hides the pilot in the car, looks from their eyes, and carries them up the shaft in real time (#634)', () => {
		const { stage, lifts, lift, ground, roof, aimAt } = liftStage();
		const { door } = ground;
		const m = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] as const;
		// On the landing: the model shows, the camera over the shoulder.
		const landing = { x: m[0] + door.out[0] * 1.2, z: m[1] + door.out[1] * 1.2 };
		const outside = createPilot(
			{ x: landing.x, y: ground.y, z: landing.z },
			ground.facing + Math.PI
		);
		for (let i = 0; i < 40; i++) stage.frame(outside, 16);
		expect(stage.aboard).toBe(false);
		// In the car: aboard, and the camera at the eyes, so the reticle's line starts at the head.
		const inCar = { x: ground.stand[0], z: ground.stand[1] };
		let pilot = aimAt(ground, inCar, roof);
		expect(stage.aboard).toBe(true);
		expect(stage.aimed).toBe(roof);
		const view = stage.frame(pilot, 16)!;
		const head = lookFrom(pilot, PILOT).head;
		expect(Math.hypot(view.eye.x - head.x, view.eye.y - head.y, view.eye.z - head.z)).toBeLessThan(
			1e-6
		);
		// The press: the doors close and the car rides, the pilot on its floor, going nowhere.
		const heard: string[] = [];
		const chimed: number[] = [];
		const walking = { ...STAND_STILL, forward: 1, jump: true, use: true };
		// What the run does (core/run `foot`): the step rides, the page is told of the ride.
		const first = rideLift(lifts, null, pilot, { ...STAND_STILL, use: true }, 16, PILOT)!;
		let trip = first.trip;
		expect(trip).toMatchObject({ building: lift.id, from: 0, to: roof });
		const counted: string[] = [];
		const ys: number[] = [];
		let carDrawn = 0;
		for (let i = 0; trip; i++) {
			expect(i).toBeLessThan(3000);
			stage.ride(trip);
			const v = stage.frame(pilot, 16)!;
			heard.push(...stage.sounds.map((s) => s.kind));
			chimed.push(...stage.chimes.map((c) => c.at.y));
			expect(stage.aboard).toBe(true);
			expect(stage.riding).toBe(pilot.position.y);
			ys.push(pilot.position.y);
			// The eye rides in the car: over its floor, under its ceiling.
			expect(v.eye.y).toBeGreaterThan(pilot.position.y + 1);
			expect(v.eye.y).toBeLessThan(pilot.position.y + 2.2);
			if (counted.at(-1) !== stage.indicator) counted.push(stage.indicator);
			const car = scene.getMeshByName('Lift car');
			if (car?.isEnabled()) {
				carDrawn++;
				// Drawn over the floors' slabs it passes, its doors and buttons with it.
				expect(car.renderingGroupId).toBe(CAR_GROUP);
				expect(scene.getMeshByName('Lift doors')!.renderingGroupId).toBe(CAR_GROUP);
				expect(scene.getMeshByName('Lift buttons')!.renderingGroupId).toBe(CAR_GROUP);
				expect(car.position.y).toBe(pilot.position.y);
			}
			({ pilot, trip } = rideLift(lifts, trip, pilot, walking, 16, PILOT)!);
		}
		// Up the shaft, never back, never a jump: the floors counted as it passes them, every one.
		for (let i = 1; i < ys.length; i++) {
			expect(ys[i]!).toBeGreaterThanOrEqual(ys[i - 1]!);
			expect(ys[i]! - ys[i - 1]!).toBeLessThan(0.2);
		}
		expect(counted).toEqual(lift.stops.map((s) => s.label));
		expect(carDrawn).toBeGreaterThan(30);
		expect(heard).toContain('close');
		// Arrived on the roof, to the millimetre: the car put away, the doors opening, the buttons live.
		expect(pilot.position.y).toBe(lift.stops[roof]!.y);
		stage.ride(null);
		for (let i = 0; i < 40; i++) {
			stage.frame(pilot, 16);
			heard.push(...stage.sounds.map((s) => s.kind));
			chimed.push(...stage.chimes.map((c) => c.at.y));
		}
		expect(heard.lastIndexOf('open')).toBeGreaterThan(heard.indexOf('close'));
		// The arrival chime (#867): once, at the roof's doors, never on a floor the car passed.
		const roofDoor = lift.stops[roof]!.door;
		expect(chimed).toHaveLength(1);
		expect(chimed[0]).toBeCloseTo(roofDoor.y0 + (roofDoor.y1 - roofDoor.y0) / 2, 6);
		expect(scene.getMeshByName('Lift car')!.isEnabled()).toBe(false);
		expect(scene.getMeshByName('Lift doors')!.renderingGroupId).toBe(WORLD_GROUP);
		expect(stage.indicator).toBe('R');
		expect(stage.inCar).toBe(roof);
		expect(stage.aboard).toBe(true);
		// Out onto the roof's landing: the model back, the camera back over the shoulder.
		const top = lift.stops[roof]!;
		const out = createPilot(
			{
				x: (top.door.a[0] + top.door.b[0]) / 2 + top.door.out[0] * 1.5,
				y: top.y,
				z: (top.door.a[1] + top.door.b[1]) / 2 + top.door.out[1] * 1.5
			},
			top.facing
		);
		let back = null;
		for (let i = 0; i < 40; i++) back = stage.frame(out, 16);
		expect(stage.aboard).toBe(false);
		const h = lookFrom(out, PILOT).head;
		expect(Math.hypot(back!.eye.x - h.x, back!.eye.z - h.z)).toBeGreaterThan(0.5);
		stage.frame(null, 16);
		expect(scene.getMeshByName('Lift car')!.isEnabled()).toBe(false);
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
		expect(stage.inCar).toBe(-1);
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

describe("the pilot's shadow (#935)", () => {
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

	function stageWith(pilotShadow?: boolean) {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 } };
		return createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {
			stream: false,
			shutters: false,
			lifts: false,
			...(pilotShadow === undefined ? {} : { pilotShadow })
		});
	}

	it('is cast whenever the pilot is on foot, from where they stand, and not once they board', () => {
		const stage = stageWith();
		expect(pilotCaster(scene)).toBeNull();
		const { door } = busyDoor();
		const x = (door.a[0] + door.b[0]) / 2 + door.out[0] * 6;
		const z = (door.a[1] + door.b[1]) / 2 + door.out[1] * 6;
		stage.frame(createPilot({ x, y: door.y0, z }, 0), 16);
		const on = pilotCaster(scene);
		expect(on).not.toBeNull();
		expect([on!.x, on!.y, on!.z]).toEqual([x, door.y0, z]);
		// Walking on: the pose counts up, so the pilot's map knows to draw again.
		stage.frame(createPilot({ x: x + 0.5, y: door.y0, z }, 0), 16);
		expect(pilotCaster(scene)!.pose).toBeGreaterThan(on!.pose);
		// Boarding: the stage is given no pilot, and the caster goes.
		stage.frame(null, 16);
		expect(pilotCaster(scene)).toBeNull();
		// Out again, and back.
		stage.frame(createPilot({ x, y: door.y0, z }, 0), 16);
		expect(pilotCaster(scene)).not.toBeNull();
		stage.dispose();
		expect(pilotCaster(scene)).toBeNull();
	});

	it('is not cast while the pilot sits in a car, and is again once they get out (#1492)', () => {
		const stage = stageWith();
		const { door } = busyDoor();
		const x = (door.a[0] + door.b[0]) / 2 + door.out[0] * 6;
		const z = (door.a[1] + door.b[1]) / 2 + door.out[1] * 6;
		const pilot = createPilot({ x, y: door.y0, z }, 0);
		stage.frame(pilot, 16);
		expect(pilotCaster(scene)).not.toBeNull();
		// In a car (core's run.drive.seat, as main.ts hands it on), at the wheel or beside it.
		const car = { hw: 0.9, hd: 2.2, h: 1.5 };
		for (const seat of ['driver', 'passenger'] as const) {
			stage.drive({ seat, ...seatSpot(car, seat) });
			stage.frame(pilot, 16);
			expect(pilotCaster(scene)).toBeNull();
			stage.frame(pilot, 16);
			expect(pilotCaster(scene)).toBeNull();
		}
		// Out of the car: the shadow is back that frame.
		stage.drive(null);
		stage.frame(pilot, 16);
		expect(pilotCaster(scene)).not.toBeNull();
		stage.dispose();
	});

	it('is never cast with ?pilotshadow=off', () => {
		const stage = stageWith(false);
		const { door } = busyDoor();
		stage.frame(createPilot({ x: door.a[0], y: door.y0, z: door.a[1] }, 0), 16);
		expect(pilotCaster(scene)).toBeNull();
		expect(scene.meshes.some((m) => m.name === 'Pilot contact shadow')).toBe(false);
		stage.dispose();
	});
});

describe("the suit's radar button's press through the stage (#1158)", () => {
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

	it('the pose follows the record', () => {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
		const { door } = busyDoor();
		const pilot = createPilot({ x: door.a[0], y: door.y0, z: door.a[1] }, 0);
		stage.frame(pilot, 16);
		expect(stage.press).toBe(0);
		stage.frame({ ...pilot, radar: { on: true, held: true, presses: 1, sinceMs: 200 } }, 16);
		expect(stage.press).toBe(1);
		stage.dispose();
	});
});

describe('the pilot breathes standing still wherever it stands (#1001)', () => {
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

	it('in the street, inside, on the roof and in the lift car, and never moves the view or the aim', () => {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const on = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
		const off = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { breath: false });
		let lift: Lift | null = null;
		for (let id = 0; id < layout.buildings.length && !lift; id++)
			if (hasLift(layout.buildings[id]!)) {
				const l = liftFor(layout, world.interior(id));
				if (l?.stops.at(-1)?.label === 'R') lift = l;
			}
		const ground = lift!.stops[0]!;
		const roof = lift!.stops.at(-1)!;
		const { door } = busyDoor();
		const mid = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] as const;
		const out = (s: typeof ground, d: number) => {
			const m = [(s.door.a[0] + s.door.b[0]) / 2, (s.door.a[1] + s.door.b[1]) / 2];
			return { x: m[0]! + s.door.out[0] * d, z: m[1]! + s.door.out[1] * d };
		};
		const places = {
			street: { x: mid[0] + door.out[0] * 4, y: door.y0, z: mid[1] + door.out[1] * 4 },
			inside: { ...out(ground, 2), y: ground.y },
			roof: { ...out(roof, 2), y: roof.y },
			car: { x: ground.stand[0], y: ground.y, z: ground.stand[1] }
		};
		for (const [name, at] of Object.entries(places)) {
			const pilot = createPilot(at, 0.3);
			on.frame(null, 16);
			off.frame(null, 16);
			for (let i = 0; i < 180; i++) {
				const a = on.frame(pilot, 16)!;
				const b = off.frame(pilot, 16)!;
				// The camera, so the reticle and the aim, follow the body, never the breath.
				expect(a.eye, name).toEqual(b.eye);
				expect(a.target, name).toEqual(b.target);
			}
			expect(on.breathing, name).toBeGreaterThan(0.9);
			expect(off.breathing, name).toBe(0);
			// Walking off, it stops at once.
			const walking = { ...pilot, vx: 1.4 };
			for (let i = 0; i < 20; i++) on.frame(walking, 16);
			expect(on.breathing, name).toBeLessThan(0.01);
		}
	});
});

describe('downed on foot, the pilot takes the guard and holds still (#1102)', () => {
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

	it('blends in within a beat, stops breathing, and breathes again on the run after', () => {
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {});
		const { door } = busyDoor();
		const pilot = createPilot(
			{
				x: (door.a[0] + door.b[0]) / 2 + door.out[0] * 4,
				y: door.y0,
				z: (door.a[1] + door.b[1]) / 2 + door.out[1] * 4
			},
			0.3
		);
		for (let i = 0; i < 180; i++) stage.frame(pilot, 16);
		expect(stage.breathing).toBeGreaterThan(0.9);
		expect(stage.guard).toBe(0);
		stage.downed(true);
		stage.frame(pilot, 16);
		expect(stage.guard).toBeGreaterThan(0);
		expect(stage.guard).toBeLessThan(0.1);
		expect(stage.breathing).toBe(0);
		for (let i = 0; i < 22; i++) stage.frame(pilot, 16);
		expect(stage.guard).toBe(1);
		// Held: a second on, nothing has moved.
		for (let i = 0; i < 60; i++) stage.frame(pilot, 16);
		expect(stage.guard).toBe(1);
		expect(stage.breathing).toBe(0);
		// R, the run again: it stands at once, and breathes once it has stood a moment.
		stage.downed(false);
		stage.frame(pilot, 16);
		expect(stage.guard).toBe(0);
		for (let i = 0; i < 180; i++) stage.frame(pilot, 16);
		expect(stage.breathing).toBeGreaterThan(0.9);
		stage.dispose();
	});
});

describe('co-op spectating streams interiors and street doors round the watched teammate (#4566)', () => {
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

	/** Two street doors in the city more than 250 m apart (past desktop drop radius 180 m). */
	function distantDoors() {
		const world = createFootWorld(layout, proxies);
		const a = busyDoor();
		const ax = (a.door.a[0] + a.door.b[0]) / 2,
			az = (a.door.a[1] + a.door.b[1]) / 2;
		let best: { id: number; door: StreetDoor; d: number } | null = null;
		for (let id = 0; id < layout.buildings.length; id++) {
			if (id === a.id) continue;
			const door = world.interior(id).doors.find((d) => d.street && d.y0 <= 1);
			if (!door) continue;
			const bx = (door.a[0] + door.b[0]) / 2,
				bz = (door.a[1] + door.b[1]) / 2;
			const d = Math.hypot(bx - ax, bz - az);
			if (d > 250 && (!best || d > best.d)) best = { id, door, d };
		}
		return { a, b: best! };
	}

	const frontOf = (door: StreetDoor, dist: number) => ({
		x: (door.a[0] + door.b[0]) / 2 + door.out[0] * dist,
		y: door.y0,
		z: (door.a[1] + door.b[1]) / 2 + door.out[1] * dist
	});

	it('streams interiors, cuts street doors and opens shutters round a watched teammate on foot while keeping your dead pilot at their own spot', () => {
		const { a, b } = distantDoors();
		const tuning = ALL_INTERIORS.desktop;
		const world = createFootWorld(layout, proxies, { stream: tuning });
		const cuts: (readonly DoorCut[])[] = [];
		const seen: ReadonlySet<number>[] = [];
		const city: CityView = {
			meshes: [],
			stats: { triangles: 0, meshes: 0 },
			doors: (d) => cuts.push(d),
			seeInto: (ids) => seen.push(new Set(ids))
		};
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, { now: fakeClock() });
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { all });

		// Player A died on foot right outside Door A.
		const spotA = frontOf(a.door, 2);
		const deadPilotA = createPilot(spotA, 0);
		stage.downed(true);
		for (let i = 0; i < 40; i++) stage.frame(deadPilotA, 16);
		expect(stage.building).toBe(a.id);
		expect(cuts.at(-1)).toContainEqual(a.door);

		// Player A spectates Player B on foot walking up to Door B (> 250 m away).
		const spotB = frontOf(b.door, 2);
		const focusB: StreamPoint = { ...spotB, headY: spotB.y + 1.68 };
		const opened: string[] = [];
		for (let i = 0; i < 120; i++) {
			stage.frame(deadPilotA, 16, undefined, false, focusB);
			for (const s of stage.sounds) if (s.kind === 'open') opened.push(s.kind);
		}

		// Interiors, street door cuts and shutters moved to Player B's building across town.
		expect(stage.building).toBe(b.id);
		expect(all.views.drawn().has(b.id)).toBe(true);
		expect(seen.at(-1)?.has(b.id)).toBe(true);
		expect(cuts.at(-1)).toContainEqual(b.door);
		expect(cuts.at(-1)).not.toContainEqual(a.door);
		expect(opened.length).toBeGreaterThanOrEqual(1);
		// Local dead pilot's own body stays at Door A (never teleported onto Player B).
		const caster = pilotCaster(scene);
		expect(caster).not.toBeNull();
		expect(Math.hypot(caster!.x - spotA.x, caster!.z - spotA.z)).toBeLessThan(0.01);

		// Switching to watch a teammate in a Veritech clears street door cuts/shutters while keeping local corpse drawn.
		stage.frame(deadPilotA, 16, undefined, false, null);
		expect(stage.building).toBe(-1);
		expect(cuts.at(-1)).toEqual([]);
		expect(stage.shutters).toBe(0);
		expect(pilotCaster(scene)).not.toBeNull();

		stage.dispose();
	});

	it('streams interiors, cuts street doors and opens shutters round a watched teammate on foot when you died in your Veritech (pilot === null)', () => {
		const { b } = distantDoors();
		const tuning = ALL_INTERIORS.desktop;
		const world = createFootWorld(layout, proxies, { stream: tuning });
		const cuts: (readonly DoorCut[])[] = [];
		const seen: ReadonlySet<number>[] = [];
		const city: CityView = {
			meshes: [],
			stats: { triangles: 0, meshes: 0 },
			doors: (d) => cuts.push(d),
			seeInto: (ids) => seen.push(new Set(ids))
		};
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, { now: fakeClock() });
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, { all });

		const spotB = frontOf(b.door, 2);
		const focusB: StreamPoint = { ...spotB, headY: spotB.y + 1.68 };
		const opened: string[] = [];
		for (let i = 0; i < 120; i++) {
			const view = stage.frame(null, 16, undefined, false, focusB);
			expect(view).toBeNull();
			for (const s of stage.sounds) if (s.kind === 'open') opened.push(s.kind);
		}

		// No ghost local pilot drawn, yet interiors, street doors and shutters stream round Player B.
		expect(pilotCaster(scene)).toBeNull();
		expect(stage.building).toBe(b.id);
		expect(all.views.drawn().has(b.id)).toBe(true);
		expect(seen.at(-1)?.has(b.id)).toBe(true);
		expect(cuts.at(-1)).toContainEqual(b.door);
		expect(opened.length).toBeGreaterThanOrEqual(1);

		// Switching away from watching a foot teammate clears street door cuts and shutters.
		stage.frame(null, 16, undefined, false, null);
		expect(stage.building).toBe(-1);
		expect(cuts.at(-1)).toEqual([]);
		expect(stage.shutters).toBe(0);

		stage.dispose();
	});
});
