import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { heightAbove } from '../gear/gear';
import { STEP_MS } from '../loop';
import { CITY_FLOOR, floorSpot, LEG_REACH, underFloor } from './floor';
import {
	createMode,
	defaultGuardianTuning,
	FOOT_RADIUS,
	stepGuardian,
	tapForm,
	type GuardianWorld,
	type ModeState
} from './guardian';

const tuning = { ...defaultGuardianTuning };
/** The hold's floor as the city has it (core/city/biome holdSlabs): a slab 60 m thick, its top the street. */
const slab: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world = (over: Partial<GuardianWorld> = {}): GuardianWorld => ({
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [slab],
	minSpeed: 40,
	...over
});
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
/** Nose down +X, level. */
const east = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

/** A fighter `y` m over the street, level at `speed`, pressing transform, stepped `seconds`: its lowest soles and its end. */
function pressLow(y: number, speed: number, w: GuardianWorld, seconds = 4) {
	let mode: ModeState = tapForm(createMode());
	let craft: FlightState = { position: { x: 0, y, z: 0 }, orientation: east, speed };
	let lowest = Infinity;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		({ mode, craft } = stepGuardian(mode, craft, still, STEP_MS, tuning, w));
		lowest = Math.min(lowest, craft.position.y);
	}
	return { mode, craft, lowest };
}

describe("Guardian never starts its ground probe under the city's floor (#902)", () => {
	it('the cause: a probe that starts inside the floor slab finds no ground at all', () => {
		// A fighter 4 m over the street presses transform: the pivot stays where it
		// was and the soles unfold under the road, so the probe a step over them is
		// inside the slab, and a box the probe is inside is no ground (gear heightAbove).
		const soles = 4 - tuning.footHeight;
		expect(heightAbove([slab], { x: 0, y: soles + tuning.stepUp, z: 0 })).toBe(Infinity);
		// From the floor up, it finds the street.
		expect(heightAbove([slab], { x: 0, y: CITY_FLOOR + tuning.stepUp, z: 0 })).toBeCloseTo(
			tuning.stepUp,
			9
		);
	});

	it('with the floor, the same press stands it on the street', () => {
		const r = pressLow(4, 100, world({ floor: CITY_FLOOR }));
		expect(r.mode.grounded).toBe(true);
		expect(r.craft.position.y).toBeCloseTo(tuning.parkFootHeight, 3);
		expect(r.lowest).toBeGreaterThan(0);
	});

	it('at every height a fighter can skim the street, slow or fast', () => {
		for (const y of [0.5, 1, 2, 3, 5, 7, 9, 11, 13])
			for (const speed of [0, 1, 40, 120, 320]) {
				const r = pressLow(y, speed, world({ floor: CITY_FLOOR }));
				expect(r.mode.grounded, `y ${y}, ${speed} m/s`).toBe(true);
				expect(r.craft.position.y - tuning.parkFootHeight, `y ${y}, ${speed} m/s`).toBeCloseTo(
					0,
					3
				);
			}
	});

	it('leaves a press well over the street as it was: the same steps with the floor or without', () => {
		const a = pressLow(30, 100, world());
		const b = pressLow(30, 100, world({ floor: CITY_FLOOR }));
		expect(b.craft.position).toEqual(a.craft.position);
	});
});

describe('floorSpot (#902)', () => {
	const building = box({ x: 0, y: 40, z: 0 }, { x: 20, y: 40, z: 20 });
	const kerb = box({ x: 0, y: 0.125, z: 0 }, { x: 200, y: 0.125, z: 200 });

	it('is where it is, with nothing in the way: a kerb or the slab itself is no obstacle', () => {
		expect(floorSpot([slab, kerb], 5, 6, 0, 1.6, 16, LEG_REACH)).toEqual({ x: 5, z: 6 });
	});

	it('is the nearest point outside a building, legs and all, never inside it', () => {
		const spot = floorSpot([slab, building], 3, 2, 0, 1.6, 16, LEG_REACH)!;
		expect(spot).not.toBeNull();
		const outX = Math.abs(spot.x) >= 20 + LEG_REACH - 1e-9;
		const outZ = Math.abs(spot.z) >= 20 + LEG_REACH - 1e-9;
		expect(outX || outZ).toBe(true);
		// The nearest: within a ring of the building's edge.
		expect(Math.min(Math.abs(spot.x), Math.abs(spot.z))).toBeLessThan(20 + LEG_REACH + 4 + 1e-9);
	});

	it('passes under nothing lower than the machine: a slab overhead at 10 m blocks a 16 m machine', () => {
		const deck = box({ x: 0, y: 11, z: 0 }, { x: 30, y: 1, z: 30 });
		const spot = floorSpot([slab, deck], 0, 0, 0, 1.6, 16, LEG_REACH)!;
		expect(Math.max(Math.abs(spot.x), Math.abs(spot.z))).toBeGreaterThanOrEqual(30 + LEG_REACH);
		// A deck higher than the machine is no obstacle.
		const high = box({ x: 0, y: 30, z: 0 }, { x: 30, y: 1, z: 30 });
		expect(floorSpot([slab, high], 0, 0, 0, 1.6, 16, LEG_REACH)).toEqual({ x: 0, z: 0 });
	});

	it('underFloor allows a little slack', () => {
		expect(underFloor(-0.4, 0)).toBe(false);
		expect(underFloor(-0.6, 0)).toBe(true);
	});

	it("LEG_REACH is Guardian's own FOOT_RADIUS", () => {
		expect(LEG_REACH).toBe(FOOT_RADIUS);
	});
});
