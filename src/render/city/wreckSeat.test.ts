/**
 * Sat in a wreck (#2568). A car that dies under its driver sinks onto its
 * belly, lopsided, on whatever slope it stopped on; the pilot in it sat where
 * the live car's seat had been, about 0.2 m up and leaning another way. Each
 * case draws the car as the game does (driveView's own instances) and holds
 * the seated pilot to that matrix: on their own page, and on another player's
 * through the room (render/mp/tabs).
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import {
	bodyTilt,
	drivableCars,
	seatSpot,
	type CarTilt,
	type Drive,
	type MovedCar
} from '../../core/drive';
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

/** The last pose each pilot view was shown. */
const shown = vi.hoisted(() => ({ last: null as unknown }));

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
	loadKit: async (scene: Scene): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('taxi', { size: 1 }, scene);
		box.setEnabled(false);
		return new Map([['rivercars/taxi', { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]]);
	}
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: () => new Promise(() => {})
}));

const FRAME = 1000 / 60;
/** Two parked taxis: the second is the one that dies, so an id is never mistaken for a place. */
const placements: Placement[] = [0, 40].map((x) => ({
	item: 'rivercars/taxi',
	x,
	y: 2,
	z: 10,
	yaw: 0,
	scale: 1,
	prop: -1
}));
const stock = drivableCars(placements);
const ID = 1;

const GROUND: readonly (readonly [string, CarTilt | undefined])[] = [
	['on the flat', undefined],
	['on a tunnel ramp', { pitch: 0.165, roll: 0, lift: 0.03 }],
	['across a slope', { pitch: -0.05, roll: 0.14, lift: 0.02 }]
];

const driven = (tilt: CarTilt | undefined, dead: boolean): Drive => ({
	id: ID,
	cls: 'sedan',
	x: 41,
	y: 2.5,
	z: 12,
	heading: 0.7,
	health: dead ? 0 : 3,
	dead,
	...(tilt ? { tilt } : {}),
	vx: 0,
	vz: 0,
	vy: 0,
	steer: 0,
	seat: 'driver',
	// Dying in a turn: its springs still ease back.
	roll: 0.02,
	pitch: -0.01,
	gas: 0,
	boost: 0
});
const poseOf = (d: Drive) => ({ position: { x: d.x, y: d.y, z: d.z }, facing: d.heading });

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
	const mesh = scene.meshes.find((m) => m.name === 'Driven cars rivercars/taxi 0') as Mesh;
	expect(mesh?.thinInstanceCount, 'the car is drawn').toBe(1);
	// The live buffer: `thinInstanceGetWorldMatrices` keeps the first frame it was asked for.
	const m = (
		mesh as unknown as { _thinInstanceDataStorage: { matrixData: Float32Array } }
	)._thinInstanceDataStorage.matrixData.slice(0, 16);
	const at = (k: number, x: number, y: number, z: number) =>
		m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!;
	return (x, y, z) => ({ x: at(0, x, y, z), y: at(1, x, y, z), z: at(2, x, y, z) });
}

/** The pilot sits in the car as it is drawn: hips on its seat, head up its own up. */
function sitsInIt(pose: PilotPose | null, when: 'alive' | 'dead') {
	const at = carDrawn();
	const spot = seatSpot(stock[ID]!, 'driver');
	const hips = at(spot.right, spot.up, spot.ahead);
	const over = at(spot.right, spot.up + 1, spot.ahead);
	const up = rotateVector(pose!.turn!, { x: 0, y: 1, z: 0 });
	const off = Math.hypot(pose!.x - hips.x, pose!.y - hips.y, pose!.z - hips.z);
	expect(off, `${when}: metres off the seat`).toBeLessThan(0.002);
	const cos = up.x * (over.x - hips.x) + up.y * (over.y - hips.y) + up.z * (over.z - hips.z);
	const deg = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
	expect(deg, `${when}: degrees off the car`).toBeLessThan(0.1);
}

/** How the page seats its own pilot, as main.ts does just before it draws the car. */
const ownTilt = (_view: DriveView, drive: Drive, _clock: number) => bodyTilt(drive, stock[ID]!);

describe('the pilot sat in a car that died under them (#2568)', () => {
	for (const [name, tilt] of GROUND) {
		const session = async () => {
			const view = createDriveView(scene, CITY_LOOK, placements);
			await Promise.resolve();
			let clock = 5000;
			const frame = (dead: boolean) => {
				const drive = driven(tilt, dead);
				const pose = seatedPose(drive.x, drive.y, drive.z, drive.heading, {
					seat: 'driver',
					...seatSpot(stock[ID]!, 'driver'),
					tilt: ownTilt(view, drive, clock)
				});
				view.frame(drive, [], poseOf(drive), { x: 40, y: 4, z: 0 }, clock);
				clock += FRAME;
				return pose;
			};
			return frame;
		};

		it(`own page, ${name}: in it alive, all through its settle, and at rest`, async () => {
			const frame = await session();
			sitsInIt(frame(false), 'alive');
			const alive = carDrawn()(0, 0, 0).y;
			for (let i = 0; i < 40; i++) sitsInIt(frame(true), 'dead');
			expect(alive - carDrawn()(0, 0, 0).y, 'the wreck sank').toBeGreaterThan(0.15);
		});

		it(`own page, ${name}: got into dead, in it from the first frame`, async () => {
			const frame = await session();
			sitsInIt(frame(true), 'dead');
		});

		it(`own page, ${name}: the wreck lies on the ground it died on`, async () => {
			const frame = await session();
			for (let i = 0; i < 40; i++) frame(true);
			const at = carDrawn();
			const nose = at(0, 0, 1).y - at(0, 0, 0).y;
			const side = at(1, 0, 0).y - at(0, 0, 0).y;
			// Its own settle is 0.05 rad at the most each way, its springs 0.02.
			expect(Math.abs(nose + (tilt?.pitch ?? 0))).toBeLessThan(0.08);
			expect(Math.abs(side - (tilt?.roll ?? 0))).toBeLessThan(0.08);
		});

		it(`another player's page, ${name}: in it alive, all through its settle, and at rest`, async () => {
			const view = createDriveView(scene, CITY_LOOK, placements);
			await Promise.resolve();
			const DIES = 60;
			const h = createHarness({
				players: 2,
				clock: 'host',
				seed: 5,
				pipes: { delay: 30, jitter: 10 },
				script(player, tick) {
					if (player === 1) return { record: record(tick), pose: line(1, tick) };
					const drive = driven(tilt, tick >= DIES);
					const { x, y, z } = drive;
					const foot = { position: { x, y, z }, facing: drive.heading, grounded: true };
					const seat = {
						craft: { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
						foot: foot as unknown as Pilot,
						mode: null,
						drive
					} as unknown as SeatSource;
					return {
						record: record(tick),
						pose: seatPose(seat, tick, stock),
						cars: { drive, cars: [], stock }
					};
				}
			});
			const body = { ownerDocument: document, append() {} } as unknown as HTMLElement;
			const client = h.clients[1]!;
			const drawn = (id: number) =>
				(view as { drawn?: (id: number) => CarTilt | null }).drawn?.(id) ?? null;
			const tabs = startMpTabs(
				...([
					scene,
					body,
					undefined,
					client,
					null,
					0,
					undefined,
					true,
					null,
					drawn
				] as unknown as Parameters<typeof startMpTabs>)
			);
			const project = () => ({ x: 0, y: 0, behind: true }) as never;
			const eye = { x: 40, y: 4, z: 0 };
			// This page's own run, as main.ts keeps it: its moved cars, told by the room.
			let cars: readonly MovedCar[] = [];
			const seen = { alive: 0, dead: 0 };
			for (let tick = 0, now = 0; tick < 150; tick++) {
				h.run(FRAME);
				now += FRAME;
				tabs.step(null, { craft: {} } as never, tick, stock);
				const act = tabs.cars({ drive: null, cars }, stock);
				if (act?.kind === 'cars') cars = act.cars;
				view.frame(null, tabs.drawnCars(now, cars, stock, null), null, eye, 5000 + now);
				shown.last = null;
				tabs.draw(now, project, { world: null, mine: null }, eye, null);
				if (!cars.length || !shown.last) continue;
				const when = cars[0]!.dead ? 'dead' : 'alive';
				sitsInIt(shown.last as PilotPose, when);
				seen[when]++;
			}
			expect(seen.alive, 'frames sat in it alive').toBeGreaterThan(20);
			expect(seen.dead, 'frames sat in the wreck').toBeGreaterThan(40);
		});
	}
});
