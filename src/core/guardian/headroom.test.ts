import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import { cityProxies, createCityGraze } from '../city/biome';
import { cityLayout } from '../city/layout';
import {
	createMode,
	defaultGuardianTuning,
	FOOT_RADIUS,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianWorld,
	type ModeState
} from './guardian';
import { bodyHeight, buriedTop, insideAny, openSpot, roofOver } from './headroom';

const tuning = { ...defaultGuardianTuning };
const { footHeight, stepUp } = tuning;
/** The street: its top face is y = 0. */
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
/** A building 40 m on a side and 16 m tall, centred on the origin. */
const building: Box = box({ x: 0, y: 8, z: 0 }, { x: 20, y: 8, z: 20 });
/** A slab 40 m on a side from 8 m to 9 m up: a ceiling lower than the machine. */
const slab: Box = box({ x: 0, y: 8.5, z: 0 }, { x: 20, y: 0.5, z: 20 });
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const forward: InputIntent = { ...still, pitch: -1 };
const east = lookRotation({ x: 1, y: 0, z: 0 });

const worldOf = (ground: readonly Box[]): GuardianWorld => ({
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	ground,
	minSpeed: 40
});

function run(
	mode: ModeState,
	craft: FlightState,
	world: GuardianWorld,
	seconds: number,
	intent: InputIntent = still
) {
	for (let t = 0; t < seconds * 1000; t += STEP_MS)
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world));
	return { mode, craft };
}

const settled = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const at = (x: number, y: number, z: number, speed = 0): FlightState => ({
	position: { x, y, z },
	orientation: east,
	speed
});
/** The soles' height: the pivot less its height in the pose it stands in (parked, it stands taller). */
const soles = (mode: ModeState, craft: FlightState) =>
	craft.position.y - tuningAt(tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
/** Outside the building's footprint, on plan. */
const outside = (p: { x: number; z: number }, b: Box) =>
	Math.abs(p.x - b.center.x) >= b.half.x || Math.abs(p.z - b.center.z) >= b.half.z;

describe('the checks (#865)', () => {
	it('stands buried legs on the box they are in, while its top is under the pivot', () => {
		expect(buriedTop([street, building], { x: 0, y: 14, z: 0 }, 19)).toBeCloseTo(16, 6);
		// Not buried: nothing between the probe and the pivot.
		expect(buriedTop([street, building], { x: 0, y: 17, z: 0 }, 22)).toBeNull();
		// The pivot inside too: that is no ground, it is inside.
		expect(buriedTop([street, building], { x: 0, y: 2, z: 0 }, 8)).toBeNull();
	});

	it('finds a ceiling lower than the machine, and none with room to spare', () => {
		const h = bodyHeight(footHeight);
		expect(roofOver([street, slab], 0, 0, stepUp, h)).toBeCloseTo(8, 6);
		expect(roofOver([street, slab], 30, 0, stepUp, h)).toBeNull();
		expect(
			roofOver([street, box({ x: 0, y: 30, z: 0 }, { x: 20, y: 1, z: 20 })], 0, 0, stepUp, h)
		).toBeNull();
	});

	it('knows a machine inside a solid from one beside it or on it', () => {
		expect(insideAny([street, building], { x: 0, y: footHeight, z: 0 })).toBe(true);
		expect(insideAny([street, building], { x: 25, y: footHeight, z: 0 })).toBe(false);
		expect(insideAny([street, building], { x: 0, y: 16 + footHeight, z: 0 })).toBe(false);
	});

	it('finds the nearest open street outside, the legs clear of the walls', () => {
		const spot = openSpot(
			[street, building],
			15,
			0,
			0,
			stepUp,
			bodyHeight(footHeight),
			FOOT_RADIUS
		)!;
		expect(spot.ground).toBeCloseTo(0, 6);
		expect(spot.x).toBeGreaterThanOrEqual(20 + FOOT_RADIUS);
		expect(spot.x).toBeLessThan(20 + FOOT_RADIUS + 3);
		expect(Math.abs(spot.z)).toBeLessThan(3);
	});
});

describe('room for the whole machine (#865)', () => {
	it('lands a fighter transformed low over a roof on the roof, never through it', () => {
		const world = worldOf([street, building]);
		for (const above of [1.5, 2, 3, 4, 5, 6]) {
			const { mode, craft } = run(tapForm(createMode()), at(0, 16 + above, 0, 5), world, 3);
			expect(mode.grounded, `${above} m over the roof`).toBe(true);
			expect(soles(mode, craft), `${above} m over the roof`).toBeCloseTo(16, 3);
		}
	});

	it('refuses a landing under a slab lower than the machine: it is put out on the street', () => {
		const world = worldOf([street, slab]);
		const air: ModeState = { ...settled(), grounded: false };
		const { mode, craft } = run(air, at(0, 1 + footHeight, 5), world, 2);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(0, 3);
		expect(outside(craft.position, slab)).toBe(true);
	});

	it('puts a machine found inside a building out on the nearest street', () => {
		const world = worldOf([street, building]);
		const { mode, craft } = stepGuardian(
			settled(),
			at(12, footHeight, 3),
			still,
			STEP_MS,
			tuning,
			world
		);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(0, 3);
		expect(craft.position.x).toBeGreaterThanOrEqual(20 + FOOT_RADIUS);
		// And it stays out.
		const after = run(mode, craft, world, 1);
		expect(outside(after.craft.position, building)).toBe(true);
	});

	it('leaves a machine walking the open street alone', () => {
		const world = worldOf([street, building]);
		const { craft } = run(settled(), at(-200, footHeight, 100), world, 2, forward);
		expect(craft.position.z).toBeCloseTo(100, 6);
		expect(craft.position.x).toBeGreaterThan(-200);
	});
});

describe("Macross City's buildings (#865)", () => {
	const layout = cityLayout(7);
	const ground = cityProxies(layout, [], { cars: false });
	const world: GuardianWorld = {
		graze: createCityGraze(layout, defaultGrazeTuning, [], { cars: false }),
		grazeRadius: defaultGrazeTuning.radius,
		ground,
		minSpeed: 40
	};
	// A building with a double-height lobby (#633), its storefront glazed two storeys tall.
	const id = layout.buildings.findIndex((b) => b.tallLobby);
	const lobby = layout.buildings[id]!;
	const g = lobby.parts[0]!;
	const inPlan = (p: { x: number; y: number; z: number }) =>
		lobby.parts.some(
			(q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1 && p.y - footHeight < q.y1 - 0.5
		);

	it('keeps a Guardian dashing into a broken storefront outside: glass is no opening for a 10 m machine', () => {
		// The craft never collides with the panes, whole or broken: the building's box stops it.
		const cz = (g.z0 + g.z1) / 2;
		const dash: InputIntent = { ...forward, boost: true };
		for (const dz of [-6, 0, 6]) {
			let mode = settled();
			let craft: FlightState = {
				position: { x: g.x0 - 30, y: g.y0 + footHeight, z: cz + dz },
				orientation: east,
				speed: 0
			};
			for (let s = 0; s < 60 * 3; s++) {
				({ mode, craft } = stepGuardian(mode, craft, dash, STEP_MS, tuning, world));
				expect(inPlan(craft.position), `step ${s}`).toBe(false);
			}
		}
	});

	it('lands a fighter transformed low over its roof on the roof, not on the lobby floor', () => {
		const top = lobby.parts.at(-1)!;
		const { mode, craft } = run(
			tapForm(createMode()),
			at((top.x0 + top.x1) / 2, top.y1 + 3, (top.z0 + top.z1) / 2, 5),
			world,
			3
		);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(top.y1, 3);
	});
});
