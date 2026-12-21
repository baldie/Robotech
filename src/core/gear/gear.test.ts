import { describe, expect, it } from 'vitest';
import { floorIndex } from '../collision/floor';
import { box } from '../collision/proxy';
import { sdf1SealedProxies } from '../collision/sdf1';
import { defaultGrazeTuning } from '../collision/graze';
import {
	PROMETHEUS_DECK,
	createIntro,
	defaultIntroTuning,
	stepIntro,
	type IntroState
} from '../intro/launch';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import {
	GEAR_PARTS,
	createGear,
	defaultGearTuning,
	gearPose,
	heightAbove,
	pickGear,
	stepGear,
	stowedOutOfFighter,
	STOWED_BY,
	type GearState
} from './gear';

const T = defaultGearTuning;
const slow = T.deploySpeed - 5;
const fast = T.retractSpeed + 5;
const low = T.deployHeight - 5;
const high = T.retractHeight + 5;

function run(state: GearState, speed: number, height: number, ms: number): GearState {
	for (let t = 0; t < ms; t += STEP_MS) state = stepGear(state, speed, height, STEP_MS, T);
	return state;
}

describe('heightAbove (#229)', () => {
	const deck = [box({ x: 0, y: -10, z: 0 }, { x: 50, y: 10, z: 50 })];

	it('is the clearance down to the top of the surface beneath', () => {
		expect(heightAbove(deck, { x: 10, y: 25, z: -20 })).toBeCloseTo(25, 9);
	});

	it('is infinite with nothing beneath: off the edge, or under the deck', () => {
		expect(heightAbove(deck, { x: 60, y: 5, z: 0 })).toBe(Infinity);
		expect(heightAbove(deck, { x: 0, y: -40, z: 0 })).toBe(Infinity);
	});

	it('is no ground from inside a box', () => {
		expect(heightAbove(deck, { x: 0, y: -5, z: 0 })).toBe(Infinity);
	});

	it('takes the nearest of stacked surfaces', () => {
		const island = box({ x: 0, y: 10, z: 0 }, { x: 5, y: 10, z: 5 });
		expect(heightAbove([...deck, island], { x: 0, y: 30, z: 0 })).toBeCloseTo(10, 9);
	});

	it('reads the SDF-1: the parked fighter sits on the Prometheus deck', () => {
		const parked = createIntro('deck').craft.position;
		expect(heightAbove(sdf1SealedProxies, parked)).toBeLessThan(T.groundHeight);
	});

	it('reads a FloorIndex identically, including after a box sinks in place (#2138)', () => {
		const building = box({ x: 12, y: 15, z: -8 }, { x: 6, y: 15, z: 6 });
		const boxes = [...deck, building];
		const index = floorIndex(boxes);
		for (const p of [
			{ x: 12, y: 40, z: -8 },
			{ x: 10, y: 25, z: -20 },
			{ x: 60, y: 5, z: 0 }
		]) {
			expect(heightAbove(index, p)).toBe(heightAbove(boxes, p));
		}
		// Sinking a building in place (#454 / #581): only center.y and half.y change.
		building.center = { x: 12, y: 3, z: -8 };
		building.half = { x: 6, y: 3, z: 6 };
		expect(heightAbove(index, { x: 12, y: 40, z: -8 })).toBe(
			heightAbove(boxes, { x: 12, y: 40, z: -8 })
		);
		expect(heightAbove(index, { x: 12, y: 40, z: -8 })).toBeCloseTo(34, 9);
	});
});

describe('the landing gear (#229)', () => {
	it('starts down on the ground, whatever the speed', () => {
		expect(createGear(0, 3, T)).toEqual({ down: true, extension: 1 });
		expect(createGear(fast, 3, T)).toEqual({ down: true, extension: 1 });
	});

	it('starts up in free flight', () => {
		expect(createGear((40 + 200) / 2, Infinity, T)).toEqual({ down: false, extension: 0 });
	});

	it('comes down on its own when slow and low', () => {
		const state = run(createGear(fast, high, T), slow, low, T.cycleSeconds * 1000 + 50);
		expect(state).toEqual({ down: true, extension: 1 });
	});

	it('stays up when slow but high, or low but fast', () => {
		expect(run(createGear(fast, high, T), slow, high, 3000).extension).toBe(0);
		expect(run(createGear(fast, high, T), fast, low, 3000).extension).toBe(0);
	});

	it('tucks away when the craft speeds up, or climbs away', () => {
		const down = run(createGear(fast, high, T), slow, low, 3000);
		expect(run(down, fast, low, 3000)).toEqual({ down: false, extension: 0 });
		expect(run(down, slow, high, 3000)).toEqual({ down: false, extension: 0 });
	});

	it('does not flicker in the band between the thresholds', () => {
		const between = (T.deploySpeed + T.retractSpeed) / 2;
		const mid = (T.deployHeight + T.retractHeight) / 2;
		const down = run(createGear(fast, high, T), slow, low, 3000);
		const up = createGear(fast, high, T);
		expect(run(down, between, mid, 3000).down).toBe(true);
		expect(run(up, between, mid, 3000).down).toBe(false);
	});

	it('takes the cycle time to travel, a step at a time, and can reverse midway', () => {
		let state = createGear(fast, high, T);
		state = run(state, slow, low, (T.cycleSeconds * 1000) / 2);
		expect(state.extension).toBeGreaterThan(0.4);
		expect(state.extension).toBeLessThan(0.6);
		const back = stepGear(state, fast, high, STEP_MS, T);
		expect(back.down).toBe(false);
		expect(back.extension).toBeLessThan(state.extension);
	});

	it('holds down on the ground even at speed: weight on wheels', () => {
		const down = createGear(0, 3, T);
		expect(run(down, fast, 3, 3000)).toEqual({ down: true, extension: 1 });
	});

	it('starts nothing down that low at speed: a fast skim keeps it up (#2271)', () => {
		const up = createGear(fast, high, T);
		expect(run(up, T.deploySpeed + 1, 3, 3000)).toEqual({ down: false, extension: 0 });
		expect(run(up, slow, 3, T.cycleSeconds * 1000 + 50)).toEqual({ down: true, extension: 1 });
	});

	it('judges the deploy cutoff on the actual speed too, the airspeed for retraction (#2271)', () => {
		const up = createGear(fast, high, T);
		const step = (s: GearState, air: number, actual: number) =>
			stepGear(s, air, low, STEP_MS, T, actual);
		// Airspeed 69, really moving 71 (the sink on top): stays up.
		expect(step(up, 69, 71).down).toBe(false);
		// 70 or below by both: comes down.
		expect(step(up, 69, T.deploySpeed).down).toBe(true);
		// Once down, the actual speed in the hysteresis band does not put it away.
		const down = run(up, slow, low, 3000);
		expect(step(down, 80, 89).down).toBe(true);
	});

	it('stays down along the catapult stroke and is tucked away soon after the bow', () => {
		let intro: IntroState = createIntro('deck');
		let gear = createGear(0, heightAbove(sdf1SealedProxies, intro.craft.position), T);
		const R = defaultGrazeTuning.radius;
		for (let i = 0; i < 60 * 60 && intro.phase !== 'flight'; i++) {
			intro = stepIntro(intro, STEP_MS, false, defaultIntroTuning, R);
			gear = stepGear(
				gear,
				intro.craft.speed,
				heightAbove(sdf1SealedProxies, intro.craft.position),
				STEP_MS,
				T
			);
			// Down the whole way over the deck; the last metres of the stroke are past the bow.
			if (intro.craft.position.x <= PROMETHEUS_DECK.bowX) expect(gear.extension).toBe(1);
		}
		expect(intro.phase).toBe('flight');
		expect(gear.down).toBe(false);
		expect(run(gear, intro.craft.speed, Infinity, T.cycleSeconds * 1000 + 50).extension).toBe(0);
	});
});

describe('gearPose (#229)', () => {
	const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

	it('names every part, each turning about its own hinge', () => {
		expect(Object.keys(gearPose(1).turn).sort()).toEqual([...GEAR_PARTS].sort());
	});

	it('is the model as authored when the gear is down, but with the doors open', () => {
		const pose = gearPose(1);
		expect(pose.legsShown).toBe(true);
		expect(pose.turn['Gear.Nose']).toEqual(IDENTITY);
		expect(pose.turn['Gear.Main']).toEqual(IDENTITY);
		for (const door of GEAR_PARTS.filter((p) => p.startsWith('GearDoor.'))) {
			expect(pose.turn[door], door).not.toEqual(IDENTITY);
		}
	});

	it('closes every door and hides the legs when the gear is up', () => {
		const pose = gearPose(0);
		expect(pose.legsShown).toBe(false);
		for (const door of GEAR_PARTS.filter((p) => p.startsWith('GearDoor.'))) {
			expect(pose.turn[door], door).toEqual(IDENTITY);
		}
	});

	it('swings the side doors down, away from the centreline, and the legs into their bays', () => {
		const pose = gearPose(1);
		const down = (part: (typeof GEAR_PARTS)[number], v: Vec3) => rotateVector(pose.turn[part], v);
		// A door's free edge from its hinge, in the model's frame (+y up, nose -z).
		expect(down('GearDoor.NoseL', { x: -0.3, y: 0, z: 0 }).y).toBeLessThan(-0.29);
		expect(down('GearDoor.NoseR', { x: 0.3, y: 0, z: 0 }).y).toBeLessThan(-0.29);
		expect(down('GearDoor.MainL', { x: 0.7, y: 0, z: 0 }).y).toBeLessThan(-0.69);
		expect(down('GearDoor.MainR', { x: -0.7, y: 0, z: 0 }).y).toBeLessThan(-0.69);
		expect(down('GearDoor.NoseFront', { x: 0, y: 0, z: 0.5 }).y).toBeLessThan(-0.49);
		// Stowed, a leg folds 48 degrees toward its bay and no further: past that
		// it breaks through the belly skin (#239 review). Its wheel, straight
		// below the hinge when down, swings aft (nose) or forward (main).
		const up = gearPose(0.0001);
		const wheel = { x: 0, y: -3, z: 0 };
		const nose = rotateVector(up.turn['Gear.Nose'], wheel);
		const main = rotateVector(up.turn['Gear.Main'], wheel);
		expect(nose.y).toBeCloseTo(-3 * Math.cos((48 * Math.PI) / 180), 6);
		expect(nose.z).toBeCloseTo(3 * Math.sin((48 * Math.PI) / 180), 6);
		expect(main.z).toBeCloseTo(-3 * Math.sin((48 * Math.PI) / 180), 6);
	});

	it('opens the doors before the legs move, and closes them after', () => {
		const early = gearPose(0.3);
		expect(early.turn['Gear.Nose']).not.toEqual(gearPose(1).turn['Gear.Nose']);
		const legs = (e: number) => gearPose(e).turn['Gear.Main'];
		// Legs stowed until the doors are open; doors open until the legs are stowed.
		expect(legs(0.2)).toEqual(legs(0.0001));
		expect(gearPose(0.3).turn['GearDoor.MainL']).toEqual(gearPose(1).turn['GearDoor.MainL']);
	});
});

describe('pickGear (#229)', () => {
	it('is on unless the URL says ?gear=off', () => {
		expect(pickGear('')).toEqual(defaultGearTuning);
		expect(pickGear('?gear=on')).toEqual(defaultGearTuning);
		expect(pickGear('?gear=off')).toBeNull();
		expect(pickGear('?gear=OFF')).toBeNull();
		expect(pickGear('?gear=0')).toBeNull();
	});
});

describe('the gear outside Fighter (#2345)', () => {
	const down = { down: true, extension: 1 };
	const fighter = { form: 'fighter', progress: 0, stand: 0 };

	it('leaves a Fighter at rest, or a run without the transform, alone', () => {
		expect(stowedOutOfFighter(down, fighter)).toBe(down);
		expect(stowedOutOfFighter(down, null)).toBe(down);
	});

	it('heads up from the press and is fully away by STOWED_BY of the transform', () => {
		const pressed = stowedOutOfFighter(down, { ...fighter, form: 'guardian' });
		expect(pressed).toEqual({ down: false, extension: 1 });
		const half = stowedOutOfFighter(down, { form: 'guardian', progress: STOWED_BY / 2, stand: 0 });
		expect(half.extension).toBeCloseTo(0.5, 9);
		for (const mode of [
			{ form: 'guardian', progress: STOWED_BY, stand: 0 },
			{ form: 'guardian', progress: 1, stand: 0 },
			{ form: 'battloid', progress: 1, stand: 0.5 },
			{ form: 'fighter', progress: 0.5, stand: 0 }
		])
			expect(stowedOutOfFighter(down, mode)).toEqual({ down: false, extension: 0 });
	});

	it('keeps the quiet flag of the transform back to Fighter (#1850)', () => {
		const quiet = { down: true, extension: 1, quiet: true };
		expect(stowedOutOfFighter(quiet, { form: 'fighter', progress: 1, stand: 0 })).toEqual({
			down: false,
			extension: 0,
			quiet: true
		});
	});
});
