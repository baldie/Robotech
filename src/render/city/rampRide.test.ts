/**
 * Up and down the tunnel's ramp (#2676). The ramp the car's middle stands on is
 * a staircase; its body rides the plane of its wheels over that (`tilt.lift`).
 * Drawn between two steps, `y` was eased and the lift was not, and down at speed
 * the lift gave up the plane while the middle hopped from step to step: car and
 * pilot shook together. Each case drives the real ramp on the fixed step and
 * draws it at a screen's own frame rate, as main.ts does: this page's driver, a
 * passenger carried by another page, and another player's car watched.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { citySim } from '../../core/city/simCity';
import { simFootWorld } from '../../core/city/simFoot';
import { floorBelow } from '../../core/collision/floor';
import { defaultGrazeTuning as GRAZE } from '../../core/collision/graze';
import {
	boardCar,
	bodyBetween,
	DRIVE,
	drivableCars,
	driveFence,
	fenceWorld,
	groundTilt,
	rideNow,
	seatSpot,
	stepDrive,
	type CarSeat,
	type Drive,
	type MovedCar
} from '../../core/drive';
import { STEP_MS } from '../../core/loop';
import { rotateVector, type Vec3 } from '../../core/math';
import { createHarness } from '../../core/net/mp/harness';
import { line, record } from '../../core/net/mp/script.checks';
import { seatPose, type SeatSource } from '../../core/net/mp/seat';
import type { Pilot } from '../../core/onfoot/pilot';
import { startMpTabs } from '../mp/tabs';
import { createDriveView, type DriveView } from './driveView';
import type { KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import type { PilotPose } from './pilotView';
import { seatedPose } from './seatedPose';
import { crawl } from '../../core/drive/gasButton.checks';

/** The last pose another player's pilot view was shown. */
const shown = vi.hoisted(() => ({ last: null as unknown }));
/** One car of each class. */
const ITEMS = vi.hoisted(
	() =>
		({
			car: 'rivercars/hatch',
			sedan: 'rivercars/taxi',
			van: 'rivercars/van'
		}) as const
);

vi.mock('./pilotView', async (original) => ({
	...(await original<object>()),
	createPilotView: () => ({
		show: (pose: unknown) => (shown.last = pose),
		grip: () => null,
		fade: () => {},
		ready: Promise.resolve(),
		materials: new Map([['suit', {}]]),
		dispose: () => {}
	})
}));
vi.mock('./kitView', async (original) => ({
	...(await original<object>()),
	loadKit: async (scene: Scene): Promise<KitItems> =>
		new Map(
			Object.values(ITEMS).map((item) => {
				const map = RawTexture.CreateRGBATexture(new Uint8Array(4).fill(255), 1, 1, scene);
				const box = CreateBox(item, { size: 1 }, scene);
				box.setEnabled(false);
				return [item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }] as const;
			})
		)
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: () => new Promise(() => {})
}));

const search = '?biome=city&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const fence = fenceWorld(driveFence(sim.layout));
const tunnel = sim.layout.tunnel!;
const mouth = tunnel.mouths[0]!;
/** Which way along x is up the ramp, and where its top is. */
const up = mouth.high === 'x0' ? -1 : 1;
const top = mouth.high === 'x0' ? mouth.x0 : mouth.x1;
const mid = (tunnel.z0 + tunnel.z1) / 2;

type Cls = keyof typeof ITEMS;
type Way = 'up' | 'down';
const CLASSES = Object.keys(ITEMS) as Cls[];
const WAYS: readonly Way[] = ['up', 'down'];
/** The button feathered to a share of its own top (#3294): under half, it keeps its wheels on every step; at its top it hops down them. */
const HELD = [0.4, 1] as const;
/** A slow phone, a 60 Hz screen just off the sim's own beat, and a fast one. */
const RATES = [35, 59, 144] as const;
const SEATS: readonly CarSeat[] = ['driver', 'passenger'];

/** The parked car a case drives, id 0: at the foot of the ramp nose up, or over its top nose down. */
const parkedFor = (cls: Cls, way: Way): Placement[] => [
	{
		item: ITEMS[cls],
		x: way === 'up' ? mouth.portal - up * 25 : top + up * 15,
		y: way === 'up' ? tunnel.road : 0,
		z: mid + (way === 'up' ? 6 : -6),
		yaw: Math.atan2(way === 'up' ? up : -up, 0),
		scale: 1,
		prop: -1
	}
];
/** The car after each fixed step, the whole ramp and some road past it. */
function ride(placements: Placement[], gas: number, way: Way): Drive[] {
	const car = drivableCars(placements)[0]!;
	let d = boardCar({ car, runs: true, seat: 'driver' }, undefined);
	const out = [d];
	const past = () => (way === 'up' ? up * (d.x - top) > 10 : up * (mouth.portal - d.x) > 10);
	while (!past() && out.length < 1800) {
		d = stepDrive(
			d,
			car,
			crawl(d, gas * DRIVE.classes[car.cls].top),
			world,
			STEP_MS,
			DRIVE,
			fence
		).drive;
		out.push(d);
	}
	expect(past(), 'the ramp was driven whole').toBe(true);
	return out;
}
/** How far the body stands over the plane of the ground its wheels are on (m). */
function overWheels(d: Drive, size: { hw: number; hd: number }) {
	const boxes = world.near(d.x, d.z, size.hd + 2, d.y - 3, d.y + 3);
	const on = groundTilt((x, y, z) => floorBelow(boxes, x, y, z), d, size, DRIVE.kerb);
	return d.tilt!.lift - on.lift;
}

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
	shown.last = null;
	const element = () => ({
		style: {},
		className: '',
		textContent: '',
		append() {},
		setAttribute() {},
		remove() {}
	});
	vi.stubGlobal('document', { createElement: element });
	vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => {
	scene.dispose();
	vi.unstubAllGlobals();
});

/** The one car drawn: a point of its own frame, in the world. */
function carDrawn(): (x: number, y: number, z: number) => Vec3 {
	const mesh = scene.meshes.find((m) => m.name.startsWith('Driven cars ')) as Mesh;
	expect(mesh?.thinInstanceCount, 'the car is drawn').toBe(1);
	const m = (
		mesh as unknown as { _thinInstanceDataStorage: { matrixData: Float32Array } }
	)._thinInstanceDataStorage.matrixData.slice(0, 16);
	const at = (k: number, x: number, y: number, z: number) =>
		m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!;
	return (x, y, z) => ({ x: at(0, x, y, z), y: at(1, x, y, z), z: at(2, x, y, z) });
}

/** What a case drew: the pilot's worst distance off their seat, and the car's middle frame by frame. */
function film(placements: Placement[]) {
	const car = drivableCars(placements)[0]!;
	const path: Vec3[] = [];
	let off = 0;
	return {
		path,
		frame(pose: PilotPose, seat: CarSeat) {
			const at = carDrawn();
			const spot = seatSpot(car, seat);
			const head = rotateVector(pose.turn!, { x: 0, y: 1, z: 0 });
			for (const h of [0, 1]) {
				const want = at(spot.right, spot.up + h, spot.ahead);
				const got = { x: pose.x + head.x * h, y: pose.y + head.y * h, z: pose.z + head.z * h };
				off = Math.max(off, Math.hypot(got.x - want.x, got.y - want.y, got.z - want.z));
			}
			path.push(at(0, 0, 0));
		},
		off: () => off
	};
}
/**
 * How the drawn height jolts: the change in its rise from frame to frame (m), 95 in 100 frames under it.
 * `fall`: what its own gravity makes of that in the air (#3267), over the ramp's top, is no jolt.
 */
function jolt(path: readonly Vec3[], fall: number) {
	const j = path
		.slice(2)
		.map((p, i) => {
			const change = p.y - 2 * path[i + 1]!.y + path[i]!.y;
			return p.y > 0.02 ? Math.min(Math.abs(change), Math.abs(change + fall)) : Math.abs(change);
		})
		.sort((a, b) => a - b);
	expect(j.length).toBeGreaterThan(50);
	return j[Math.floor(j.length * 0.95)]!;
}
/** The pilot stays in the seat of a car that glides. */
function glides(shot: ReturnType<typeof film>, fall = 0, most = 0.012) {
	expect(shot.off(), 'metres the pilot leaves the seat').toBeLessThan(0.002);
	expect(jolt(shot.path, fall), 'metres the car jolts a frame').toBeLessThan(most);
}

const EYE = { x: 0, y: 4, z: 0 };
/** This page's own car and pilot, a frame at `alpha` between two steps, as main.ts draws them. */
function drawOwn(view: DriveView, placements: Placement[], a: Drive, b: Drive, alpha: number) {
	const mix = (p: number, q: number) => p + (q - p) * alpha;
	const position = { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z) };
	const body = bodyBetween(a, b, alpha);
	const pose = seatedPose(position.x, position.y, position.z, b.heading, {
		seat: b.seat,
		...seatSpot(drivableCars(placements)[0]!, b.seat),
		tilt: view.stance(body, 5000)
	});
	view.frame(body, [], { position, facing: b.heading }, EYE, 5000);
	return pose;
}
/** Every frame of a screen at `fps` over `steps`: the two steps it falls between, and how far. */
function frames(steps: number, fps: number, draw: (step: number, alpha: number) => void) {
	for (let ms = STEP_MS * 1.3; ms < (steps - 1) * STEP_MS; ms += 1000 / fps) {
		const step = Math.floor(ms / STEP_MS);
		draw(step, ms / STEP_MS - step);
	}
}

describe('a car on the tunnel ramp, drawn between steps (#2676)', () => {
	for (const cls of CLASSES)
		for (const way of WAYS)
			for (const gas of HELD)
				it(`own page, ${cls} ${way} at ${gas}: it glides, the pilot in their seat`, async () => {
					const placements = parkedFor(cls, way);
					const steps = ride(placements, gas, way);
					const view = createDriveView(scene, CITY_LOOK, placements);
					await Promise.resolve();
					for (const seat of SEATS)
						for (const fps of RATES) {
							const shot = film(placements);
							frames(steps.length, fps, (k, alpha) => {
								const [a, b] = [steps[k]!, steps[k + 1]!];
								shot.frame(drawOwn(view, placements, { ...a, seat }, { ...b, seat }, alpha), seat);
							});
							glides(shot, DRIVE.gravity / fps ** 2);
						}
				});

	for (const cls of CLASSES)
		for (const way of WAYS)
			it(`its body rides on its wheels, ${cls} ${way} at full throttle, neither sunk nor afloat`, () => {
				const placements = parkedFor(cls, way);
				const size = drivableCars(placements)[0]!;
				// Clear of the ramp's ends, where the body is still turning.
				const [lo, hi] = [Math.min(top, mouth.portal) + 12, Math.max(top, mouth.portal) - 12];
				const on = ride(placements, 1, way).filter((d) => d.x > lo && d.x < hi);
				expect(on.length).toBeGreaterThan(60);
				for (const d of on) expect(Math.abs(overWheels(d, size)), `at x ${d.x}`).toBeLessThan(0.06);
			});
});

describe('the same ramp in a room (#2676)', () => {
	/** Two pages: player 0 drives `steps`; page 1 is `mine`, on its own craft or in the passenger's seat. */
	async function room(placements: Placement[], steps: readonly Drive[], passenger: boolean) {
		const stock = drivableCars(placements);
		const view = createDriveView(scene, CITY_LOOK, placements);
		await Promise.resolve();
		const seated = (drive: Drive) =>
			({
				craft: { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
				foot: {
					position: { x: drive.x, y: drive.y, z: drive.z },
					facing: drive.heading,
					grounded: true
				} as unknown as Pilot,
				mode: null,
				drive
			}) as unknown as SeatSource;
		// Parked a while first, so the room has everyone in it before the car moves.
		const REST = 60;
		const at = (tick: number) => steps[Math.min(steps.length - 1, Math.max(0, tick - REST))]!;
		let drive: Drive | null = passenger ? { ...steps[0]!, seat: 'passenger', drivenBy: 1 } : null;
		const h = createHarness({
			players: 2,
			clock: 'host',
			seed: 5,
			pipes: { delay: 30, jitter: 10 },
			script(player, tick) {
				if (player === 1 && !drive) return { record: record(tick), pose: line(1, tick) };
				const d = player === 1 ? drive! : at(tick);
				return {
					record: record(tick),
					pose: seatPose(seated(d), tick, stock),
					cars: { drive: d, cars: [], stock }
				};
			}
		});
		const body = { ownerDocument: document, append() {} } as unknown as HTMLElement;
		const client = h.clients[1]!;
		const tabs = startMpTabs(
			scene,
			body,
			undefined,
			client,
			null,
			0,
			undefined,
			true,
			null,
			view.drawn
		);
		const project = () => ({ x: 0, y: 0, behind: true }) as never;
		let cars: readonly MovedCar[] = [];
		const own = film(placements);
		const other = film(placements);
		for (let tick = 0; tick < REST + steps.length; tick++) {
			h.run(STEP_MS);
			tabs.step(null, { craft: {} } as never, tick, stock);
			const before = drive;
			const act = tabs.cars({ drive, cars }, stock);
			if (act?.kind === 'cars') {
				// As core/run `sharedCars`: the car this pilot is in carries them, any other is a moved car.
				if (drive) drive = rideNow(drive, act.cars[0]!, STEP_MS) ?? drive;
				else cars = act.cars;
			}
			// Three frames a step, each its own way between the steps.
			for (const alpha of [0.2, 0.55, 0.9]) {
				const now = h.clock.now - STEP_MS + alpha * STEP_MS;
				if (tick < REST) {
					if (alpha === 0.9) client.remotes(now);
					if (!cars.length && !drive) continue;
				}
				let mine: PilotPose | null = null;
				if (drive && before) {
					mine = drawOwn(view, placements, before, drive, alpha);
					const mix = (p: number, q: number) => p + (q - p) * alpha;
					const [a, b] = [before, drive];
					tabs.drawnCars(now, cars, stock, {
						id: 0,
						position: { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z) },
						facing: b.heading
					});
				} else view.frame(null, tabs.drawnCars(now, cars, stock, null), null, EYE, 5000);
				shown.last = null;
				tabs.draw(now, project, { world: null, mine: null }, EYE, null);
				if (tick < REST) continue;
				if (mine) own.frame(mine, 'passenger');
				if (shown.last) other.frame(shown.last as PilotPose, 'driver');
			}
		}
		return { own, other };
	}

	for (const cls of CLASSES)
		for (const way of WAYS) {
			it(`another player's ${cls} ${way}, watched: it glides, its driver in their seat`, async () => {
				const placements = parkedFor(cls, way);
				const { other } = await room(placements, ride(placements, 1, way), false);
				expect(other.path.length).toBeGreaterThan(300);
				glides(other);
			});
			it(`a passenger's own ${cls} ${way}: it glides, both of them in their seats`, async () => {
				const placements = parkedFor(cls, way);
				const { own, other } = await room(placements, ride(placements, 1, way), true);
				expect(other.path.length).toBeGreaterThan(300);
				glides(own);
				glides(other);
			});
		}
});
